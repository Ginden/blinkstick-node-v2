import { describe, expect, it } from 'vitest';
import { createRecordingStrip } from './helpers/single-led-recording-transport';

describe('legacy morph', () => {
  it('a two-step morph from black finishes on the exact target', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.morph(255, 0, 0, { duration: 40, steps: 2 });
    expect(transport.sent).toEqual([
      [1, 127, 0, 0],
      [1, 255, 0, 0],
    ]);
  });

  it('a three-step morph does not stop short of the target due to rounding', async () => {
    const { stick, transport } = createRecordingStrip();
    transport.setFirstPixel([0, 10, 0]);
    await stick.morph(0, 255, 0, { duration: 60, steps: 3 });
    expect(transport.sent.at(-1)).toEqual([1, 0, 255, 0]);
  });

  it('a positive duration shorter than one default step still reaches the target', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.morph('red', { duration: 20 });
    expect(transport.sent).toEqual([[1, 255, 0, 0]]);
  });

  it('the full-duration path consumes the requested duration', async () => {
    const { stick, transport } = createRecordingStrip();
    const t0 = performance.now();
    await stick.morph(0, 0, 255, { duration: 100, steps: 5 });
    // Timers may fire up to ~1ms early relative to performance.now().
    expect(performance.now() - t0).toBeGreaterThanOrEqual(98);
    expect(transport.sent).toHaveLength(5);
    expect(transport.sent.at(-1)).toEqual([1, 0, 0, 255]);
  });

  it('cancellation stops further writes before the endpoint', async () => {
    const { stick, transport } = createRecordingStrip();
    const controller = new AbortController();
    transport.onSend = () => controller.abort();
    await expect(
      stick.morph(255, 0, 0, { duration: 1000, steps: 10, signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(transport.sent).toEqual([[1, 25, 0, 0]]);
  });

  it('an already-aborted signal prevents any write', async () => {
    const { stick, transport } = createRecordingStrip();
    await expect(
      stick.morph(255, 0, 0, { duration: 100, steps: 2, signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(transport.sent).toEqual([]);
  });
});

describe('legacy pulse', () => {
  it('reaches the requested peak and ends black', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.pulse(200, 100, 50, { duration: 40, steps: 2 });
    expect(transport.sent).toEqual([
      [1, 100, 50, 25],
      [1, 200, 100, 50],
      [1, 100, 50, 25],
      [1, 0, 0, 0],
    ]);
  });

  it('keeps the requested index and channel through the final write', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.pulse(200, 100, 50, { duration: 40, steps: 2, index: 2, channel: 1 });
    expect(transport.sent[1]).toEqual([5, 1, 2, 200, 100, 50]);
    expect(transport.sent.at(-1)).toEqual([5, 1, 2, 0, 0, 0]);
    expect(transport.sent.map((report) => report.slice(0, 3))).toEqual(
      Array(transport.sent.length).fill([5, 1, 2]),
    );
  });
});
