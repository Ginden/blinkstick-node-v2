import { Buffer } from 'node:buffer';
import type { HID } from 'node-hid';
import { BlinkStick } from '../../src/core/blinkstick';
import { BlinkstickSync } from '../../src/core/versions/blinkstick.sync';
import { MinimalDeviceInfo, UsbTransport } from '../../src/transport';

export type Deferred<T = void> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
};

export function deferred<T = void>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * Lets all currently queued microtasks and immediately-ready promise chains settle.
 */
export async function flushPromises(rounds = 20) {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
  }
}

export const flexInfo: MinimalDeviceInfo = {
  product: 'BlinkStick Flex',
  serialNumber: 'BS000001-3.0',
  manufacturer: 'Agile Innovative Ltd',
  vendorId: 0x20a0,
  productId: 0x41e5,
  release: 0x203,
};

/**
 * Fake transport recording every feature report sent to it.
 *
 * Writes resolve immediately unless `holdWrites` is set; then each write stays pending
 * until released through `pendingWrites`.
 */
export class RecordingTransport extends UsbTransport {
  public readonly sent: Buffer[] = [];
  public readonly sentAfterClose: Buffer[] = [];
  public closed = false;
  public holdWrites = false;
  public readonly pendingWrites: Deferred<number>[] = [];
  /** Responses for getFeatureReport, by report ID */
  public readonly reports = new Map<number, Buffer>();
  /** Optional failure injected into the next sendFeatureReport call */
  public failNextWrite: Error | null = null;

  constructor(private readonly info: MinimalDeviceInfo = flexInfo) {
    super();
  }

  async sendFeatureReport(data: Buffer): Promise<number> {
    if (this.failNextWrite) {
      const err = this.failNextWrite;
      this.failNextWrite = null;
      throw err;
    }
    const copy = Buffer.from(data);
    (this.closed ? this.sentAfterClose : this.sent).push(copy);
    if (this.holdWrites) {
      const d = deferred<number>();
      this.pendingWrites.push(d);
      return d.promise;
    }
    return data.length;
  }

  async getFeatureReport(reportId: number, reportLength: number): Promise<Buffer> {
    return this.reports.get(reportId) ?? Buffer.alloc(reportLength);
  }

  getDeviceInfo(): MinimalDeviceInfo {
    return this.info;
  }

  async close(): Promise<unknown> {
    this.closed = true;
    return undefined;
  }

  /** Releases the oldest pending write */
  releaseWrite() {
    const d = this.pendingWrites.shift();
    if (!d) throw new Error('No pending write');
    d.resolve(0);
  }

  /** Reports whose first byte is one of the bulk "set N pixels" report IDs */
  bulkWrites(): Buffer[] {
    return this.sent.filter((r) => r[0] >= 6 && r[0] <= 9);
  }
}

/**
 * Concrete async BlinkStick on top of a fake transport.
 */
export class FakeBlinkStick extends BlinkStick<RecordingTransport> {
  public readonly isSync = false;

  constructor(transport: RecordingTransport = new RecordingTransport()) {
    super(transport);
  }
}

/**
 * In-memory node-hid `HID` replacement for {@link BlinkstickSync}, recording calls into a shared log.
 */
export function createFakeHid(log: string[], info: MinimalDeviceInfo = flexInfo): HID {
  const fake = {
    sendFeatureReport(data: Buffer | number[]) {
      const bytes = Array.from(data);
      log.push(`send:${bytes[0]}`);
      return bytes.length;
    },
    getFeatureReport(reportId: number, length: number) {
      log.push(`get:${reportId}`);
      const report = new Array<number>(length).fill(0);
      report[0] = reportId;
      if (reportId === 0x81) {
        report[1] = 3;
      }
      return report;
    },
    getDeviceInfo() {
      return info;
    },
    close() {},
  };
  return fake as unknown as HID;
}

export function createSyncStick(log: string[]) {
  return new BlinkstickSync(createFakeHid(log));
}
