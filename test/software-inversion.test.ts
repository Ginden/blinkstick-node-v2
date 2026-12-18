import { describe, expect, it } from 'vitest';
import {
  createRecordingLegacyStick,
  createRecordingStrip,
} from './helpers/single-led-recording-transport';

describe('software inversion', () => {
  it('the inverse property toggles inversion on and back off', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.setColor(1, 2, 3);
    stick.inverse = true;
    await stick.setColor(1, 2, 3);
    stick.inverse = false;
    await stick.setColor(1, 2, 3);
    expect(transport.sent).toEqual([
      [1, 1, 2, 3],
      [1, 254, 253, 252],
      [1, 1, 2, 3],
    ]);
  });

  it('setInverse toggles inversion on and back off', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.setColor(1, 2, 3);
    stick.setInverse(true);
    await stick.setColor(1, 2, 3);
    stick.setInverse(false);
    await stick.setColor(1, 2, 3);
    expect(transport.sent).toEqual([
      [1, 1, 2, 3],
      [1, 254, 253, 252],
      [1, 1, 2, 3],
    ]);
  });

  it('blink inverts the on-color once and sends inverted logical black at the requested address', async () => {
    const { stick, transport } = createRecordingStrip();
    stick.inverse = true;
    await stick.blink(10, 20, 30, { index: 3, delay: 1 });
    expect(transport.sent).toEqual([
      [5, 0, 3, 245, 235, 225],
      [5, 0, 3, 255, 255, 255],
    ]);
  });

  it('software color patch does not undo inversion when it writes once', async () => {
    const { stick, transport } = createRecordingLegacyStick();
    expect(stick.requiresSoftwareColorPatch).toBe(true);
    stick.inverse = true;
    await stick.setColor(1, 2, 3);
    expect(transport.sent).toEqual([[1, 254, 253, 252]]);
  });

  it('software color patch keeps inversion when it emits two writes', async () => {
    const { stick, transport } = createRecordingLegacyStick();
    stick.inverse = true;
    // Device currently shows (253, 254, 252); logical (1, 2, 3) maps to (254, 253, 252) - the R/G swap case.
    transport.setFirstPixel([253, 254, 252]);
    await stick.setColor(1, 2, 3);
    expect(transport.sent).toEqual([
      [1, 252, 254, 252],
      [1, 254, 253, 252],
    ]);
  });

  it('legacy morph starts from the logical color of an inverted device', async () => {
    const { stick, transport } = createRecordingStrip();
    stick.inverse = true;
    // Device bytes (155, 255, 255) are logical (100, 0, 0).
    transport.setFirstPixel([155, 255, 255]);
    await stick.morph(200, 0, 0, { duration: 40, steps: 2 });
    expect(transport.sent).toEqual([
      [1, 105, 255, 255],
      [1, 55, 255, 255],
    ]);
  });
});
