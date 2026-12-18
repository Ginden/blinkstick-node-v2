import type { Device } from 'usb';
import { PRODUCT_ID, VENDOR_ID } from '../../src/consts/consts';

/**
 * In-memory stand-in for a `usb` (libusb) device, modelling the parts of the node-usb API the SDK uses:
 * handle open/close, string descriptors, interface claim/release and kernel driver attachment.
 *
 * Every state change is appended to the shared `log`, so tests can assert on ordering where ordering is the contract
 * (e.g. "handle closed after release completed").
 */
export class FakeLibUsbInterface {
  public claimed = false;
  public claimError: Error | null = null;
  public releaseError: Error | null = null;
  /** When true, release callbacks wait for {@link completeRelease}. */
  public deferRelease = false;
  private pendingRelease: (() => void) | null = null;

  constructor(
    private readonly log: string[],
    public readonly interfaceNumber: number,
    public kernelDriverActive: boolean,
  ) {}

  isKernelDriverActive() {
    return this.kernelDriverActive;
  }

  detachKernelDriver() {
    if (!this.kernelDriverActive) {
      throw new Error('LIBUSB_ERROR_NOT_FOUND');
    }
    this.kernelDriverActive = false;
    this.log.push(`detach:${this.interfaceNumber}`);
  }

  attachKernelDriver() {
    if (this.kernelDriverActive) {
      throw new Error('LIBUSB_ERROR_BUSY');
    }
    this.kernelDriverActive = true;
    this.log.push(`attach:${this.interfaceNumber}`);
  }

  claim() {
    if (this.claimError) {
      throw this.claimError;
    }
    this.claimed = true;
    this.log.push(`claim:${this.interfaceNumber}`);
  }

  release(closeEndpoints: boolean, cb: (err?: Error) => void) {
    this.log.push(`release-start:${this.interfaceNumber}`);
    const finish = () => {
      if (!this.claimed) {
        cb(new Error('LIBUSB_ERROR_NOT_FOUND: interface not claimed'));
        return;
      }
      if (this.releaseError) {
        cb(this.releaseError);
        return;
      }
      this.claimed = false;
      this.log.push(`release-done:${this.interfaceNumber}`);
      cb();
    };
    if (this.deferRelease) {
      this.pendingRelease = finish;
    } else {
      setImmediate(finish);
    }
  }

  completeRelease() {
    const pending = this.pendingRelease;
    if (!pending) {
      throw new Error('No release pending');
    }
    this.pendingRelease = null;
    pending();
  }
}

export type FakeLibUsbDeviceOptions = {
  vendorId?: number;
  productId?: number;
  serialNumber?: string;
  product?: string;
  manufacturer?: string;
  release?: number;
  /** Kernel driver state of each interface; its length defines the interface count. */
  kernelDrivers?: boolean[];
  openError?: Error;
  stringDescriptorError?: Error;
};

export class FakeLibUsbDevice {
  public readonly log: string[] = [];
  public openCount = 0;
  public isOpen = false;
  public interfaces: FakeLibUsbInterface[] | undefined = undefined;
  /** Interfaces persist across open/close, like the hardware they model. */
  public readonly allInterfaces: FakeLibUsbInterface[];
  public readonly deviceDescriptor;
  private readonly strings: Record<number, string>;

  constructor(private readonly options: FakeLibUsbDeviceOptions = {}) {
    this.deviceDescriptor = {
      idVendor: options.vendorId ?? VENDOR_ID,
      idProduct: options.productId ?? PRODUCT_ID,
      bcdDevice: options.release ?? 0x0201,
      iManufacturer: 1,
      iProduct: 2,
      iSerialNumber: 3,
    };
    this.strings = {
      1: options.manufacturer ?? 'Agile Innovative Ltd',
      2: options.product ?? 'BlinkStick Strip',
      3: options.serialNumber ?? 'BS000001-3.0',
    };
    this.allInterfaces = (options.kernelDrivers ?? [false]).map(
      (active, i) => new FakeLibUsbInterface(this.log, i, active),
    );
  }

  open() {
    if (this.options.openError) {
      throw this.options.openError;
    }
    if (this.isOpen) {
      throw new Error('Device already open');
    }
    this.isOpen = true;
    this.openCount++;
    this.interfaces = this.allInterfaces;
    this.log.push('open');
  }

  close() {
    if (!this.isOpen) {
      throw new Error('Device not open');
    }
    this.isOpen = false;
    this.interfaces = undefined;
    this.log.push('close');
  }

  getStringDescriptor(index: number, cb: (err?: Error, value?: string) => void) {
    setImmediate(() => {
      if (!this.isOpen) {
        cb(new Error('LIBUSB_ERROR_NO_DEVICE'));
      } else if (this.options.stringDescriptorError) {
        cb(this.options.stringDescriptorError);
      } else {
        cb(undefined, this.strings[index]);
      }
    });
  }

  asDevice(): Device {
    return this as unknown as Device;
  }
}
