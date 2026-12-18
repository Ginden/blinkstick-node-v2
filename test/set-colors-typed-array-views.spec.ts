import { describe, expect, it } from 'vitest';
import { Buffer } from 'node:buffer';
import {
  BulkColorRecordingTransport,
  BulkColorTestBlinkStick,
  decodePixelWrites,
  distinctColors,
  flexDeviceInfo,
  toGrb,
} from './helpers/bulk-color-recording-transport';
import { FeatureReportId } from '../src/types';
import { asBuffer } from '../src/utils/as-buffer';

const SENTINEL_BEFORE = [99, 98, 97];
const SENTINEL_AFTER = [96, 95, 94];

function setup(isLinux: boolean) {
  const transport = new BulkColorRecordingTransport(flexDeviceInfo);
  const device = new BulkColorTestBlinkStick(transport, { isLinux });
  return { transport, device };
}

function expectedSet8PixelsReport(channel: number, grb: number[]): Buffer {
  const report = Buffer.alloc(2 + 8 * 3);
  report[0] = FeatureReportId.Set8Pixels;
  report[1] = channel;
  Buffer.from(grb).copy(report, 2);
  return report;
}

describe('setColors with views over larger buffers', () => {
  it('sends only the bytes of a view starting mid-buffer in a bulk report', async () => {
    const { transport, device } = setup(false);
    const backing = new Uint8Array([...SENTINEL_BEFORE, 5, 6, 7, ...SENTINEL_AFTER]);
    const view = backing.subarray(3, 6);

    await device.setColors(1, view);

    expect(transport.sent).toEqual([expectedSet8PixelsReport(1, [5, 6, 7])]);
  });

  it('sends only the bytes of a view starting mid-buffer through per-pixel Linux writes', async () => {
    const { transport, device } = setup(true);
    const colors = distinctColors(18);
    const backing = new Uint8Array([...SENTINEL_BEFORE, ...toGrb(colors), ...SENTINEL_AFTER]);
    const view = backing.subarray(SENTINEL_BEFORE.length, backing.length - SENTINEL_AFTER.length);

    await device.setColors(2, view);

    expect(decodePixelWrites(transport.sent)).toEqual(
      colors.map((rgb, index) => ({ channel: 2, index, rgb })),
    );
  });

  it.each([
    [
      'zero-offset Uint8Array shorter than its backing store',
      () => new Uint8Array([5, 6, 7, 96, 95, 94]).subarray(0, 3),
    ],
    ['Node Buffer subarray', () => Buffer.from([99, 98, 97, 5, 6, 7, 96]).subarray(3, 6)],
    ['ordinary array', () => [5, 6, 7]],
    ['full-length Uint8Array', () => new Uint8Array([5, 6, 7])],
  ])('sends exactly the GRB bytes of a %s', async (_name, makeData) => {
    const { transport, device } = setup(false);

    await device.setColors(0, makeData());

    expect(transport.sent).toEqual([expectedSet8PixelsReport(0, [5, 6, 7])]);
  });
});

describe('asBuffer', () => {
  it('shares memory with the Uint8Array view it wraps', () => {
    const backing = new Uint8Array([1, 2, 3, 4, 5]);

    asBuffer(backing.subarray(1, 4))[0] = 42;

    expect([...backing]).toEqual([1, 42, 3, 4, 5]);
  });
});
