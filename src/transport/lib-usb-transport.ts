import { MinimalDeviceInfo, UsbTransport } from './usb-transport';
import type { Device as LibUsbDevice, Interface as LibUsbInterface } from 'usb';
import { promisify } from 'node:util';
import { assert } from 'tsafe';
import { asBuffer } from '../utils';

function isDeviceOpen(device: LibUsbDevice): boolean {
  return Boolean(device.interfaces);
}

/**
 * Runs cleanup steps after `primary` failure, rethrowing `primary`.
 * Cleanup errors are not lost: they are reported together with the primary error.
 */
function failWithCleanup(primary: unknown, cleanups: (() => void)[]): never {
  const cleanupErrors = runAll(cleanups);
  if (cleanupErrors.length === 0) {
    throw primary;
  }
  throw new AggregateError(
    [primary, ...cleanupErrors],
    `LibUSB setup failed and cleanup was incomplete: ${String(primary)}`,
  );
}

function runAll(steps: (() => void)[]): unknown[] {
  const errors: unknown[] = [];
  for (const step of steps) {
    try {
      step();
    } catch (err) {
      errors.push(err);
    }
  }
  return errors;
}

/**
 * @summary Interface claimed by a {@link LibUsbTransport}, along with whether the SDK had to detach a kernel driver to do so.
 * @category Adapters
 */
export type LibUsbInterfaceClaim = {
  readonly iface: LibUsbInterface;
  readonly detachedKernelDriver: boolean;
};

/**
 * Claims the first interface of an open device, detaching the kernel driver if needed.
 * On failure, re-attaches a driver detached here.
 */
function claimFirstInterface(device: LibUsbDevice): LibUsbInterfaceClaim {
  const iface = device.interfaces?.[0];
  assert(iface, 'Device must have at least one interface');
  let detachedKernelDriver = false;
  if (iface.isKernelDriverActive()) {
    iface.detachKernelDriver();
    detachedKernelDriver = true;
  }
  try {
    iface.claim();
  } catch (err) {
    failWithCleanup(err, detachedKernelDriver ? [() => iface.attachKernelDriver()] : []);
  }
  return { iface, detachedKernelDriver };
}

/**
 * @summary UsbTransport implementation using the 'usb' (libusb) library.
 * @remarks Transport created by {@link LibUsbTransport.open} or {@link LibUsbTransport.buildFromDevice} owns the device handle
 * and the claimed interface: {@link LibUsbTransport.close} releases that interface (and only that one),
 * re-attaches the kernel driver if the SDK detached it, and closes the handle.
 * @category Adapters
 */
export class LibUsbTransport extends UsbTransport {
  protected readonly wIndex = 0;
  private closing: Promise<void> | null = null;

  /**
   * @param device Open libusb device. The transport takes ownership of it and closes it on {@link close}.
   * @param minimalDeviceInfo Device metadata.
   * @param claim Interface claimed for this transport, released on {@link close}.
   */
  public constructor(
    public device: LibUsbDevice,
    protected readonly minimalDeviceInfo: MinimalDeviceInfo,
    protected readonly claim: LibUsbInterfaceClaim | null = null,
  ) {
    super();
  }

  /**
   * Opens a USB device and creates a LibUsbTransport for it.
   * If any setup step fails, everything acquired so far (claim, detached driver, handle) is undone.
   */
  static async open(device: LibUsbDevice): Promise<LibUsbTransport> {
    device.open();
    try {
      return await LibUsbTransport.buildFromDevice(device);
    } catch (err) {
      failWithCleanup(err, [() => device.close()]);
    }
  }

  /**
   * Creates a new instance of LibUsbTransport from an already open USB device.
   * @remarks On failure, the claim and kernel-driver detachment made here are undone, but the handle is left open
   * (the caller opened it). Use {@link LibUsbTransport.open} to have the handle managed too.
   */
  static async buildFromDevice(device: LibUsbDevice): Promise<LibUsbTransport> {
    const minimalDeviceInfo = await LibUsbTransport.calculateMinimalDeviceInfo(device);
    const claim = claimFirstInterface(device);
    return new LibUsbTransport(device, minimalDeviceInfo, claim);
  }

  /**
   * Calculates minimal device information from a USB device.
   * This includes vendorId, productId, release, manufacturer, product, and serialNumber.
   */
  static async calculateMinimalDeviceInfo(device: LibUsbDevice): Promise<MinimalDeviceInfo> {
    if (isDeviceOpen(device)) {
      const desc = device.deviceDescriptor;

      const [manufacturer, product, serialNumber] = (await Promise.all([
        promisify((cb) => device.getStringDescriptor(desc.iManufacturer, cb))(),
        promisify((cb) => device.getStringDescriptor(desc.iProduct, cb))(),
        promisify((cb) => device.getStringDescriptor(desc.iSerialNumber, cb))(),
      ])) as string[];

      return {
        vendorId: desc.idVendor,
        productId: desc.idProduct,
        release: desc.bcdDevice,
        manufacturer,
        product,
        serialNumber,
      };
    } else {
      try {
        device.open();
        return await LibUsbTransport.calculateMinimalDeviceInfo(device);
      } finally {
        device.close();
      }
    }
  }

  async sendFeatureReport(data: Buffer | number[]): Promise<number> {
    const buffer = asBuffer(data);
    const reportId = buffer[0]; // HID reports start with reportId

    const bmRequestType = 0x20;
    const wValue = (3 << 8) | reportId; // 3 = Feature report type

    const ret = await new Promise<Buffer | number | undefined>((resolve, reject) => {
      this.device.controlTransfer(
        bmRequestType,
        0x09, // bRequest: SET_REPORT
        wValue, // wValue: (3=Feature) << 8 | reportId
        this.wIndex, // wIndex: interface number
        buffer,
        (err, b) => (err ? reject(err) : resolve(b)),
      );
    });
    if (typeof ret === 'number') {
      return ret; // If the return type is a number, return it directly
    }
    return ret!.length;
  }

  async getFeatureReport(reportId: number, reportLength: number): Promise<Buffer> {
    const ret = await new Promise((resolve, reject) => {
      this.device.controlTransfer(
        0xa1, // bmRequestType: Device to host | Class | Interface
        0x01, // bRequest: GET_REPORT
        (3 << 8) | reportId, // wValue: (3=Feature) << 8 | reportId
        this.wIndex, // wIndex: interface number
        reportLength,
        (err, data) => (err ? reject(err) : resolve(data)),
      );
    });
    if (!Buffer.isBuffer(ret)) {
      throw Object.assign(new Error('Expected a Buffer from getFeatureReport'), {
        returnValue: ret,
      });
    }
    return ret;
  }

  getDeviceInfo(): MinimalDeviceInfo {
    return this.minimalDeviceInfo;
  }

  /**
   * Releases the claimed interface (awaiting libusb), re-attaches a kernel driver detached by the SDK, and closes the handle.
   * Repeated calls return the same promise; resources are released at most once.
   */
  close(): Promise<void> {
    this.closing ??= this.teardown();
    return this.closing;
  }

  private async teardown(): Promise<void> {
    const errors: unknown[] = [];
    const claim = this.claim;
    if (claim) {
      try {
        await promisify((cb: (err?: unknown) => void) => claim.iface.release(true, cb))();
      } catch (err) {
        errors.push(err);
      }
    }
    errors.push(
      ...runAll([
        ...(claim?.detachedKernelDriver ? [() => claim.iface.attachKernelDriver()] : []),
        () => this.device.close(),
      ]),
    );
    if (errors.length === 1) {
      throw errors[0];
    }
    if (errors.length > 1) {
      throw new AggregateError(errors, 'Failed to close LibUSB device cleanly');
    }
  }
}
