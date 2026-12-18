import { describe, expect, it } from 'vitest';
import {
  BulkColorRecordingTransport,
  BulkColorTestBlinkStick,
  decodePixelWrites,
  distinctColors,
  proDeviceInfo,
  toGrb,
} from './helpers/bulk-color-recording-transport';
import type { RgbTuple } from '../src/types/rgb-tuple';

function setup(isLinux: boolean) {
  const transport = new BulkColorRecordingTransport(proDeviceInfo);
  const device = new BulkColorTestBlinkStick(transport, { isLinux });
  return { transport, device };
}

describe('setColors per-channel capacity', () => {
  it('sends a 64-pixel single-channel frame intact', async () => {
    const { transport, device } = setup(false);
    const colors = distinctColors(64);

    await device.setColors(1, toGrb(colors));

    expect(decodePixelWrites(transport.sent)).toEqual(
      colors.map((rgb, index) => ({ channel: 1, index, rgb })),
    );
  });

  it.each([false, true])(
    'rejects a 65-pixel frame before writing anything (linux: %s)',
    async (isLinux) => {
      const { transport, device } = setup(isLinux);
      const colors: RgbTuple[] = [...distinctColors(64), [250, 5, 125]];

      await expect(device.setColors(0, toGrb(colors))).rejects.toBeInstanceOf(RangeError);
      expect(transport.attempts).toEqual([]);
    },
  );
});

describe('all-LED operations on a device configured above 64 LEDs', () => {
  it.each([false, true])('leds().setColor rejects before writing (linux: %s)', async (isLinux) => {
    const { transport, device } = setup(isLinux);

    await expect(device.leds().setColor([10, 20, 30])).rejects.toBeInstanceOf(RangeError);
    expect(transport.attempts).toEqual([]);
  });

  it.each([false, true])('turnOffAll rejects before writing (linux: %s)', async (isLinux) => {
    const { transport, device } = setup(isLinux);

    await expect(device.turnOffAll()).rejects.toBeInstanceOf(RangeError);
    expect(transport.attempts).toEqual([]);
  });

  it('leds().setColor covers every LED of a Pro configured with 64 LEDs', async () => {
    const { transport, device } = setup(false);
    device.ledCount = 64;

    await device.leds().setColor([10, 20, 30]);

    expect(decodePixelWrites(transport.sent)).toEqual(
      Array.from({ length: 64 }, (_, index) => ({ channel: 0, index, rgb: [10, 20, 30] })),
    );
  });
});
