import { Buffer } from 'node:buffer';
import { BlinkStick } from '../../src/core/blinkstick';
import { MinimalDeviceInfo, UsbTransport } from '../../src/transport';
import { FeatureReportId } from '../../src/types';
import type { RgbTuple } from '../../src/types/rgb-tuple';

export class SimulatedUsbError extends Error {}

type RecordingTransportOptions = {
  /** Return true to make this particular write attempt fail. */
  failWhen?: (report: Buffer) => boolean;
  /** Builds the device reply for a feature report read. */
  reply?: (reportId: number, length: number) => Buffer;
};

/**
 * Fake transport that records every feature report written to it (copied at the time of writing),
 * optionally fails selected writes and answers reads from a callback.
 */
export class BulkColorRecordingTransport extends UsbTransport {
  /** Every write attempt, including failed ones. */
  readonly attempts: Buffer[] = [];
  /** Successful writes only. */
  readonly sent: Buffer[] = [];
  readonly reads: { reportId: number; length: number }[] = [];

  constructor(
    private readonly info: MinimalDeviceInfo,
    private readonly options: RecordingTransportOptions = {},
  ) {
    super();
  }

  async sendFeatureReport(data: Buffer): Promise<number> {
    const copy = Buffer.from(data);
    this.attempts.push(copy);
    if (this.options.failWhen?.(copy)) {
      throw new SimulatedUsbError('simulated USB failure');
    }
    this.sent.push(copy);
    return copy.length;
  }

  async getFeatureReport(reportId: number, length: number): Promise<Buffer> {
    this.reads.push({ reportId, length });
    if (!this.options.reply) {
      throw new Error('No reply configured');
    }
    return this.options.reply(reportId, length);
  }

  getDeviceInfo(): MinimalDeviceInfo {
    return this.info;
  }

  async close(): Promise<void> {}
}

export class BulkColorTestBlinkStick extends BlinkStick<BulkColorRecordingTransport> {
  public readonly isSync = false;

  constructor(transport: BulkColorRecordingTransport, { isLinux }: { isLinux: boolean }) {
    super(transport);
    this.isLinux = isLinux;
  }
}

export const flexDeviceInfo: MinimalDeviceInfo = {
  product: 'BlinkStick Flex',
  serialNumber: 'BS000001-3.0',
  vendorId: 0x20a0,
  productId: 0x41e5,
  manufacturer: 'Agile Innovative Ltd',
  release: 0x203,
};

export const proDeviceInfo: MinimalDeviceInfo = {
  product: 'BlinkStick Pro',
  serialNumber: 'BS000002-3.0',
  vendorId: 0x20a0,
  productId: 0x41e5,
  manufacturer: 'Agile Innovative Ltd',
  release: 0x200,
};

export type DecodedPixelWrite = { channel: number; index: number; rgb: RgbTuple };

const bulkReportIds = new Set<number>([
  FeatureReportId.Set8Pixels,
  FeatureReportId.Set16Pixels,
  FeatureReportId.Set32Pixels,
  FeatureReportId.Set64Pixels,
]);

/**
 * Decodes recorded reports into per-pixel writes, independently of the order they were sent in.
 * Bulk reports are GRB-encoded after a [reportId, channel] header; single-pixel reports are
 * [reportId, channel, index, r, g, b].
 */
export function decodePixelWrites(reports: Buffer[]): DecodedPixelWrite[] {
  const writes: DecodedPixelWrite[] = [];
  for (const report of reports) {
    if (bulkReportIds.has(report[0])) {
      const channel = report[1];
      for (let offset = 2, index = 0; offset + 2 < report.length; offset += 3, index++) {
        writes.push({
          channel,
          index,
          rgb: [report[offset + 1], report[offset], report[offset + 2]],
        });
      }
    } else if (report[0] === FeatureReportId.SetArbitraryPixel) {
      writes.push({ channel: report[1], index: report[2], rgb: [report[3], report[4], report[5]] });
    } else {
      throw new Error(`Unexpected report id ${report[0]}`);
    }
  }
  return writes.sort((a, b) => a.index - b.index);
}

/** Distinct, nonzero, asymmetric colour for every pixel index below 64. */
export function distinctColor(index: number): RgbTuple {
  return [1 + index, 65 + index, 129 + index];
}

/** Encodes colours as the GRB byte stream expected by `setColors`. */
export function toGrb(colors: RgbTuple[]): number[] {
  return colors.flatMap(([r, g, b]) => [g, r, b]);
}

export function distinctColors(count: number): RgbTuple[] {
  return Array.from({ length: count }, (_, i) => distinctColor(i));
}
