import { Buffer } from 'node:buffer';
import { BlinkStick } from '../../src/core/blinkstick';
import { MinimalDeviceInfo, UsbTransport } from '../../src/transport';

/**
 * In-memory transport that records every feature report written to it
 * and emulates the colour state of the first pixel so read-back works.
 */
export class SingleLedRecordingTransport extends UsbTransport {
  /** Successfully written reports, as plain byte arrays. */
  readonly sent: number[][] = [];
  /** Number of `sendFeatureReport` calls, including failed ones. */
  sendAttempts = 0;
  /** Number of `getFeatureReport` calls, including failed ones. */
  readAttempts = 0;
  /** Errors to throw from upcoming `sendFeatureReport` calls, consumed in order. */
  readonly sendFailures: Error[] = [];
  /** Errors to throw from upcoming `getFeatureReport` calls, consumed in order. */
  readonly readFailures: Error[] = [];
  /** Called after each successful write. */
  onSend: ((data: number[]) => void) | null = null;

  private firstPixel: [number, number, number] = [0, 0, 0];

  constructor(private readonly info: MinimalDeviceInfo) {
    super();
  }

  async sendFeatureReport(data: Buffer): Promise<number> {
    this.sendAttempts++;
    const failure = this.sendFailures.shift();
    if (failure) {
      throw failure;
    }
    const bytes = [...data];
    this.sent.push(bytes);
    if (bytes[0] === 1) {
      this.firstPixel = [bytes[1], bytes[2], bytes[3]];
    } else if (bytes[0] === 5 && bytes[1] === 0 && bytes[2] === 0) {
      this.firstPixel = [bytes[3], bytes[4], bytes[5]];
    }
    this.onSend?.(bytes);
    return data.length;
  }

  async getFeatureReport(reportId: number, reportLength: number): Promise<Buffer> {
    this.readAttempts++;
    const failure = this.readFailures.shift();
    if (failure) {
      throw failure;
    }
    const buffer = Buffer.alloc(reportLength);
    buffer[0] = reportId;
    if (reportId === 1) {
      buffer.set(this.firstPixel, 1);
    }
    return buffer;
  }

  /** Presets the colour the device reports for the first pixel. */
  setFirstPixel(rgb: [number, number, number]) {
    this.firstPixel = rgb;
  }

  getDeviceInfo(): MinimalDeviceInfo {
    return this.info;
  }

  async close(): Promise<void> {}
}

export class RecordingBlinkStick extends BlinkStick<SingleLedRecordingTransport> {
  public readonly isSync = false;

  constructor(transport: SingleLedRecordingTransport) {
    super(transport);
  }
}

/** 8-LED BlinkStick Strip with current firmware. */
export function createRecordingStrip() {
  const transport = new SingleLedRecordingTransport({
    product: 'BlinkStick Strip',
    serialNumber: 'BS000001-3.0',
    manufacturer: 'Agile Innovative Ltd',
    vendorId: 0x20a0,
    productId: 0x41e5,
    release: 0x201,
  });
  return { transport, stick: new RecordingBlinkStick(transport) };
}

/** Original BlinkStick with 1.2 firmware, which needs `requiresSoftwareColorPatch`. */
export function createRecordingLegacyStick() {
  const transport = new SingleLedRecordingTransport({
    product: 'BlinkStick',
    serialNumber: 'BS000002-1.2',
    manufacturer: 'Agile Innovative Ltd',
    vendorId: 0x20a0,
    productId: 0x41e5,
    release: 0x100,
  });
  return { transport, stick: new RecordingBlinkStick(transport) };
}
