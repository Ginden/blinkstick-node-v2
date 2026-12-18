import type { Device, HID, HIDAsync } from 'node-hid';
import { PRODUCT_ID, VENDOR_ID } from '../../src/consts/consts';

/**
 * In-memory BlinkStick behind node-hid: feature reports written to it are stored per report ID
 * and returned by later reads, like the device's nonvolatile info blocks.
 */
export class FakeHidDevice {
  public readonly writes: Buffer[] = [];
  /** Number of handles opened and not yet closed. */
  public openHandles = 0;
  public getDeviceInfoError: Error | null = null;
  public getFeatureReportError: Error | null = null;
  /** Thrown by node-hid when opening this device. */
  public openError: Error | null = null;
  /** When set, async opens of this device wait for it. */
  public openGate: Promise<void> | null = null;
  public openCount = 0;
  private readonly reports = new Map<number, Buffer>();

  constructor(public readonly info: Device) {}

  static withSerial(serialNumber: string, path = `/dev/hidraw-${serialNumber}`) {
    return new FakeHidDevice({
      vendorId: VENDOR_ID,
      productId: PRODUCT_ID,
      path,
      serialNumber,
      manufacturer: 'Agile Innovative Ltd',
      product: 'BlinkStick Strip',
      release: 0x201,
      interface: 0,
    });
  }

  /** Puts raw report content on the device, as if written earlier by some other software. */
  store(report: Buffer) {
    this.reports.set(report[0], Buffer.from(report));
  }

  async getDeviceInfo(): Promise<Device> {
    if (this.getDeviceInfoError) {
      throw this.getDeviceInfoError;
    }
    return this.info;
  }

  async sendFeatureReport(data: Buffer | number[]): Promise<number> {
    return this.writeReport(data);
  }

  async getFeatureReport(reportId: number, reportLength: number): Promise<Buffer> {
    return this.readReport(reportId, reportLength);
  }

  private writeReport(data: Buffer | number[]): number {
    this.assertOpen();
    const buffer = Buffer.from(data);
    this.writes.push(buffer);
    this.reports.set(buffer[0], buffer);
    return buffer.length;
  }

  private readReport(reportId: number, reportLength: number): Buffer {
    this.assertOpen();
    if (this.getFeatureReportError) {
      throw this.getFeatureReportError;
    }
    const report = Buffer.alloc(reportLength, 0);
    report[0] = reportId;
    this.reports.get(reportId)?.copy(report, 0, 0, reportLength);
    return report;
  }

  async close() {
    this.closeHandle();
  }

  private closeHandle() {
    this.assertOpen();
    this.openHandles--;
  }

  /** Simulates `HIDAsync.open()`. */
  async openAsync(): Promise<HIDAsync> {
    await this.openGate;
    return this.openSync().asHidAsync();
  }

  /** Simulates `new HID()`. */
  openSync(): this {
    if (this.openError) {
      throw this.openError;
    }
    this.openCount++;
    this.openHandles++;
    return this;
  }

  /** Synchronous node-hid `HID` view of the same device. */
  asHidSync(): HID {
    const sync = {
      getDeviceInfo: () => this.info,
      sendFeatureReport: (data: Buffer | number[]) => this.writeReport(data),
      getFeatureReport: (reportId: number, reportLength: number) =>
        this.readReport(reportId, reportLength),
      close: () => this.closeHandle(),
    };
    return sync as unknown as HID;
  }

  asHidAsync(): HIDAsync {
    return this as unknown as HIDAsync;
  }

  private assertOpen() {
    if (this.openHandles === 0) {
      throw new Error('HID device is not open');
    }
  }
}
