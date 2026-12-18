import { describe, expect, it } from 'vitest';
import { Buffer } from 'node:buffer';
import {
  BulkColorRecordingTransport,
  BulkColorTestBlinkStick,
  decodePixelWrites,
  distinctColors,
  flexDeviceInfo,
  SimulatedUsbError,
  toGrb,
} from './helpers/bulk-color-recording-transport';
import { FeatureReportId } from '../src/types';

const CHANNEL = 2;
const HIDRAW_MAX_REPORT_LENGTH = 64;

function isSinglePixelWriteFor(index: number) {
  return (report: Buffer) => report[0] === FeatureReportId.SetArbitraryPixel && report[2] === index;
}

function setup(failWhen?: (report: Buffer) => boolean) {
  const transport = new BulkColorRecordingTransport(flexDeviceInfo, { failWhen });
  const device = new BulkColorTestBlinkStick(transport, { isLinux: true });
  return { transport, device };
}

describe('setColors on Linux', () => {
  it('sends 16 LEDs as a single 16-pixel report', async () => {
    const { transport, device } = setup();
    const colors = distinctColors(16);

    await device.setColors(CHANNEL, toGrb(colors));

    expect(transport.sent).toEqual([
      Buffer.from([FeatureReportId.Set16Pixels, CHANNEL, ...toGrb(colors)]),
    ]);
  });

  it.each([17, 21, 22])(
    'writes each of %i LEDs exactly once without exceeding the hidraw report size',
    async (ledCount) => {
      const { transport, device } = setup();
      const colors = distinctColors(ledCount);

      await device.setColors(CHANNEL, toGrb(colors));

      expect(transport.attempts.filter((r) => r.length > HIDRAW_MAX_REPORT_LENGTH)).toEqual([]);
      expect(decodePixelWrites(transport.attempts)).toEqual(
        colors.map((rgb, index) => ({ channel: CHANNEL, index, rgb })),
      );
    },
  );

  it('rethrows a persistent failure of a pixel within the supported range after retrying', async () => {
    const { transport, device } = setup(isSinglePixelWriteFor(17));

    await expect(device.setColors(CHANNEL, toGrb(distinctColors(20)))).rejects.toBeInstanceOf(
      SimulatedUsbError,
    );
    expect(transport.attempts.filter(isSinglePixelWriteFor(17)).length).toBeGreaterThan(1);
  });

  it('tolerates failures of pixels above the observed Flex limit (best effort)', async () => {
    const { transport, device } = setup(isSinglePixelWriteFor(23));
    const colors = distinctColors(25);

    await device.setColors(CHANNEL, toGrb(colors));

    expect(decodePixelWrites(transport.sent)).toEqual(
      colors
        .map((rgb, index) => ({ channel: CHANNEL, index, rgb }))
        .filter(({ index }) => index !== 23),
    );
  });
});
