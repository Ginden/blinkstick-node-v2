import { afterAll, afterEach, describe, expect, it } from 'vitest';
import * as dgram from 'node:dgram';
import {
  LatestFrameWriter,
  parseFrame,
  startDeviceListener,
  type DeviceListener,
  type LedFrame,
  type LedTarget,
} from './listener.mts';

type Write = { kind: 'single'; rgb: number[] } | { kind: 'multi'; data: number[] };

/**
 * Fake BlinkStick: records every write; each write stays pending until the test settles it.
 */
class FakeDevice implements LedTarget {
  readonly writes: Write[] = [];
  outstanding = 0;
  maxOutstanding = 0;
  #settlers: { resolve: () => void; reject: (e: Error) => void }[] = [];
  #waiters: { count: number; resolve: () => void }[] = [];

  leds() {
    return { setColor: (rgb: number[]) => this.#record({ kind: 'single', rgb: [...rgb] }) };
  }

  setColors(_channel: 0, data: Buffer) {
    return this.#record({ kind: 'multi', data: [...data] });
  }

  /** Resolves once at least `count` writes have started. */
  writesStarted(count: number): Promise<void> {
    if (this.writes.length >= count) return Promise.resolve();
    return new Promise((resolve) => this.#waiters.push({ count, resolve }));
  }

  completeNext() {
    this.#settlers.shift()!.resolve();
  }

  failNext(error: Error) {
    this.#settlers.shift()!.reject(error);
  }

  #record(write: Write): Promise<void> {
    this.writes.push(write);
    this.outstanding++;
    this.maxOutstanding = Math.max(this.maxOutstanding, this.outstanding);
    for (const w of this.#waiters.filter((w) => this.writes.length >= w.count)) w.resolve();
    return new Promise<void>((resolve, reject) => {
      this.#settlers.push({ resolve, reject });
    }).finally(() => this.outstanding--);
  }
}

function single(r: number, g: number, b: number): LedFrame {
  return { kind: 'single', rgb: [r, g, b] };
}

function multi(...bytes: number[]): LedFrame {
  return { kind: 'multi', data: Buffer.from(bytes) };
}

function asWrite(frame: LedFrame): Write {
  return frame.kind === 'single'
    ? { kind: 'single', rgb: [...frame.rgb] }
    : { kind: 'multi', data: [...frame.data] };
}

function noErrorExpected(error: unknown): never {
  throw error;
}

describe('parseFrame', () => {
  it('treats a 3-byte datagram as one color for all LEDs', () => {
    expect(parseFrame(Buffer.from([1, 2, 3]))).toEqual({ kind: 'single', rgb: [1, 2, 3] });
  });

  it('treats a multiple of 3 bytes as per-LED data', () => {
    expect(parseFrame(Buffer.from([1, 2, 3, 4, 5, 6]))).toEqual(multi(1, 2, 3, 4, 5, 6));
  });

  it.each([[[]], [[1]], [[1, 2, 3, 4]]])('rejects malformed datagram %j', (bytes) => {
    expect(parseFrame(Buffer.from(bytes))).toBeNull();
  });
});

describe.each([
  ['single-color', (n: number) => single(n, n, n)],
  ['multi-LED', (n: number) => multi(n, 0, 0, 0, n, 0)],
])('LatestFrameWriter with %s frames', (_name, frameFor) => {
  it('keeps one write in flight and delivers the newest frame of a burst last', async () => {
    const device = new FakeDevice();
    const writer = new LatestFrameWriter(device, noErrorExpected);

    writer.submit(frameFor(1));
    await device.writesStarted(1);
    for (let n = 2; n <= 50; n++) writer.submit(frameFor(n));

    expect(device.writes).toEqual([asWrite(frameFor(1))]);
    device.completeNext();
    await device.writesStarted(2);
    device.completeNext();
    await writer.whenIdle();

    expect(device.writes).toEqual([asWrite(frameFor(1)), asWrite(frameFor(50))]);
    expect(device.maxOutstanding).toBe(1);
  });

  it('lets a second device progress while the first is blocked', async () => {
    const blocked = new FakeDevice();
    const other = new FakeDevice();
    const blockedWriter = new LatestFrameWriter(blocked, noErrorExpected);
    const otherWriter = new LatestFrameWriter(other, noErrorExpected);

    blockedWriter.submit(frameFor(1));
    await blocked.writesStarted(1);
    otherWriter.submit(frameFor(7));
    await other.writesStarted(1);
    other.completeNext();
    await otherWriter.whenIdle();

    expect(other.writes).toEqual([asWrite(frameFor(7))]);
    expect(blocked.outstanding).toBe(1);
    blocked.completeNext();
    await blockedWriter.whenIdle();
  });

  it('reports a failed write and processes the next frame', async () => {
    const device = new FakeDevice();
    const failures: { error: unknown; frame: LedFrame }[] = [];
    const writer = new LatestFrameWriter(device, (error, frame) => failures.push({ error, frame }));
    const unplugged = new Error('unplugged');

    writer.submit(frameFor(1));
    await device.writesStarted(1);
    device.failNext(unplugged);
    await writer.whenIdle();
    writer.submit(frameFor(2));
    await device.writesStarted(2);
    device.completeNext();
    await writer.whenIdle();

    expect(failures).toEqual([{ error: unplugged, frame: frameFor(1) }]);
    expect(device.writes).toEqual([asWrite(frameFor(1)), asWrite(frameFor(2))]);
  });
});

describe('startDeviceListener', () => {
  let listener: DeviceListener | undefined;
  const client = dgram.createSocket('udp4');

  afterEach(async () => {
    await listener?.close();
    listener = undefined;
  });

  afterAll(() => client.close());

  it('binds to loopback and forwards a local datagram to its device', async () => {
    const device = new FakeDevice();
    listener = await startDeviceListener({
      device,
      label: 'test',
      port: 0,
      onWriteError: noErrorExpected,
    });

    expect(listener.address.address).toBe('127.0.0.1');
    client.send(Buffer.from([10, 20, 30]), listener.address.port, '127.0.0.1');
    await device.writesStarted(1);
    device.completeNext();

    expect(device.writes).toEqual([{ kind: 'single', rgb: [10, 20, 30] }]);
  });

  it('routes datagrams to the device of the receiving port', async () => {
    const first = new FakeDevice();
    const second = new FakeDevice();
    const listeners = await Promise.all(
      [first, second].map((device, i) =>
        startDeviceListener({ device, label: `d${i}`, port: 0, onWriteError: noErrorExpected }),
      ),
    );
    try {
      client.send(Buffer.from([1, 2, 3, 4, 5, 6]), listeners[1].address.port, '127.0.0.1');
      await second.writesStarted(1);
      second.completeNext();

      expect(second.writes).toEqual([{ kind: 'multi', data: [1, 2, 3, 4, 5, 6] }]);
      expect(first.writes).toEqual([]);
    } finally {
      await Promise.all(listeners.map((l) => l.close()));
    }
  });
});
