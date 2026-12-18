import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Buffer } from 'node:buffer';
import { SimpleFrame } from '../src/animations/frame/simple-frame';
import type { AnimationRunner } from '../src/animations/animation-runner';
import type { RgbTuple } from '../src/types';
import {
  FakeBlinkStick,
  RecordingTransport,
  deferred,
  flushPromises,
} from './helpers/runner-fake-transport';

const RED: RgbTuple = [255, 0, 0];
const GREEN: RgbTuple = [0, 255, 0];
const BLUE: RgbTuple = [0, 0, 255];
const LONG = 60_000;

/** Colour of the first LED in a bulk report (wire order is GRB) */
function firstLed(report: Buffer): RgbTuple {
  return [report[3], report[2], report[4]];
}

async function waitFor(condition: () => boolean) {
  for (let i = 0; i < 100; i++) {
    if (condition()) return;
    await new Promise((r) => setImmediate(r));
  }
  throw new Error('Condition not met');
}

function* endless(color: RgbTuple, duration = LONG) {
  while (true) yield new SimpleFrame(color, duration);
}

/** Yields one frame, then waits for `gate` before yielding another one */
async function* frameThenGate(color: RgbTuple, gate: Promise<void>, duration = 0) {
  yield new SimpleFrame(color, duration);
  await gate;
  yield new SimpleFrame(color, duration);
}

describe('AnimationRunner ownership and cancellation', () => {
  let transport: RecordingTransport;
  let stick: FakeBlinkStick;
  let runner: AnimationRunner;

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    transport = new RecordingTransport();
    stick = new FakeBlinkStick(transport);
    stick.ledCount = 3;
    runner = stick.animation!;
  });

  afterEach(async () => {
    await runner.stop();
    vi.restoreAllMocks();
  });

  const colorsWritten = () => transport.bulkWrites().map(firstLed);

  it('a replaced run settling does not release the successor’s ownership', async () => {
    const gate = deferred();
    async function* waitingA() {
      await gate.promise;
      yield new SimpleFrame(RED, LONG);
    }
    const a = runner.runNew([waitingA()]);
    const b = runner.runNew([endless(GREEN)]);
    await waitFor(() => transport.bulkWrites().length === 1);

    gate.resolve();
    await expect(a).resolves.toBeUndefined();

    await expect(runner.run([endless(BLUE)])).rejects.toThrow('already running');
    expect(colorsWritten()).toEqual([GREEN]);

    await runner.stop();
    await expect(b).resolves.toBeUndefined();
  });

  it('a setup failure leaves the runner usable for the next run', async () => {
    await expect(runner.runNew([])).rejects.toThrow();

    await runner.run([[new SimpleFrame(BLUE, 16)]]);

    expect(colorsWritten()).toEqual([BLUE]);
  });

  it('invalid input does not stop the active run', async () => {
    const active = runner.runNew([endless(GREEN)]);
    await waitFor(() => transport.bulkWrites().length === 1);

    await expect(runner.runNew([42 as never])).rejects.toThrow();

    await expect(runner.run([endless(BLUE)])).rejects.toThrow('already running');
    await runner.stop();
    await active;
  });

  it('finite runAndForget() calls back once with null', async () => {
    const done = deferred();
    const cb = vi.fn(() => done.resolve());

    runner.runAndForget([[new SimpleFrame(BLUE, 16)]], cb);
    await done.promise;
    await flushPromises();

    expect(cb.mock.calls).toEqual([[null]]);
  });

  it('runAndForget() replaced by another run calls back with null', async () => {
    const cb = vi.fn();
    runner.runAndForget([endless(RED)], cb);
    await waitFor(() => transport.bulkWrites().length === 1);

    runner.runAndForget([endless(GREEN)]);
    await waitFor(() => cb.mock.calls.length > 0);

    expect(cb.mock.calls).toEqual([[null]]);
  });

  it('stop() while waiting for a frame duration resolves the run', async () => {
    const running = runner.run([endless(RED)]);
    await waitFor(() => transport.bulkWrites().length === 1);

    await runner.stop();

    await expect(running).resolves.toBeUndefined();
  });

  it('stop() while waiting for the next frame resolves the run and the source writes nothing more', async () => {
    const gate = deferred();
    const running = runner.run([frameThenGate(RED, gate.promise)]);
    await waitFor(() => transport.bulkWrites().length === 1);

    await runner.stop();
    await expect(running).resolves.toBeUndefined();
    gate.resolve();
    await flushPromises();

    expect(colorsWritten()).toEqual([RED]);
  });

  it('caller abort during a frame duration rejects with the caller’s reason', async () => {
    const controller = new AbortController();
    const reason = new Error('caller gave up');
    const running = runner.run([endless(RED)], { signal: controller.signal });
    await waitFor(() => transport.bulkWrites().length === 1);

    controller.abort(reason);

    await expect(running).rejects.toBe(reason);
  });

  it('caller abort while waiting for the next frame rejects with the caller’s reason', async () => {
    const controller = new AbortController();
    const reason = new Error('caller gave up');
    const gate = deferred();
    const running = runner.run([frameThenGate(RED, gate.promise)], { signal: controller.signal });
    await waitFor(() => transport.bulkWrites().length === 1);

    controller.abort(reason);

    await expect(running).rejects.toBe(reason);
    gate.resolve();
  });

  it('a transport failure rejects the run with that error and releases ownership', async () => {
    const failure = new Error('USB gone');
    transport.failWrites = failure;

    await expect(runner.run([endless(RED)])).rejects.toBe(failure);

    transport.failWrites = null;
    await runner.run([[new SimpleFrame(BLUE, 16)]]);
    expect(colorsWritten()).toEqual([BLUE]);
  });

  it('close() waits for an in-flight frame write and no frame reaches the closed device', async () => {
    transport.holdWrites = true;
    const running = runner.run([endless(RED, 0)]);
    await waitFor(() => transport.pendingWrites.length === 1);

    const closing = stick.close();
    await flushPromises();
    expect(transport.closed).toBe(false);

    transport.releaseWrite();
    await closing;
    await expect(running).resolves.toBeUndefined();
    await flushPromises();

    expect(transport.closed).toBe(true);
    expect(transport.sentAfterClose).toEqual([]);
  });

  it('a replacement writes only after the old run’s in-flight write, and the old run never writes again', async () => {
    transport.holdWrites = true;
    const a = runner.runNew([endless(RED, 0)]);
    await waitFor(() => transport.pendingWrites.length === 1);

    const b = runner.runNew([endless(GREEN)]);
    await flushPromises();
    expect(colorsWritten()).toEqual([RED]);

    transport.releaseWrite();
    await expect(a).resolves.toBeUndefined();
    await waitFor(() => transport.pendingWrites.length === 1);
    transport.releaseWrite();
    await flushPromises();

    expect(colorsWritten()).toEqual([RED, GREEN]);
    await runner.stop();
    await b;
  });

  it('changing the LED count stops an animation built for the old topology', async () => {
    const running = runner.run([endless(RED)]);
    await waitFor(() => transport.bulkWrites().length === 1);

    stick.ledCount = 5;

    await expect(running).resolves.toBeUndefined();
    expect(colorsWritten()).toEqual([RED]);
  });
});
