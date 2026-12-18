import { describe, expect, it } from 'vitest';
import { Buffer } from 'node:buffer';
import {
  BulkColorRecordingTransport,
  BulkColorTestBlinkStick,
  distinctColor,
  distinctColors,
  proDeviceInfo,
  toGrb,
} from './helpers/bulk-color-recording-transport';
import { FeatureReportId } from '../src/types';

const pixelsPerReport: Record<number, number> = {
  [FeatureReportId.Set8Pixels]: 8,
  [FeatureReportId.Set16Pixels]: 16,
  [FeatureReportId.Set32Pixels]: 32,
  [FeatureReportId.Set64Pixels]: 64,
};

/** Simulates a device whose pixel `i` currently shows `distinctColor(i)`. */
function deviceReply(reportId: number, length: number): Buffer {
  if (reportId === FeatureReportId.SetFirst) {
    const reply = Buffer.alloc(length);
    reply[0] = reportId;
    Buffer.from(distinctColor(0)).copy(reply, 1);
    return reply;
  }
  const pixels = pixelsPerReport[reportId];
  return Buffer.from([reportId, 0, ...toGrb(distinctColors(pixels))]).subarray(0, length);
}

function setup(reply: (reportId: number, length: number) => Buffer = deviceReply) {
  const transport = new BulkColorRecordingTransport(proDeviceInfo, { reply });
  const device = new BulkColorTestBlinkStick(transport, { isLinux: false });
  return { transport, device };
}

describe('getColor', () => {
  it.each([8, 16, 32, 64])(
    'returns all components of the last pixel of a %i-pixel report',
    async (tier) => {
      const { device } = setup();

      expect(await device.getColor(tier - 1)).toEqual(distinctColor(tier - 1));
    },
  );

  it.each([
    [8, FeatureReportId.Set16Pixels],
    [16, FeatureReportId.Set32Pixels],
    [32, FeatureReportId.Set64Pixels],
  ])('reads index %i with the next larger report', async (index, expectedReportId) => {
    const { transport, device } = setup();

    const color = await device.getColor(index);

    expect(color).toEqual(distinctColor(index));
    expect(transport.reads.map((r) => r.reportId)).toEqual([expectedReportId]);
  });

  it('reads pixel 0 through the first-pixel RGB report', async () => {
    const { transport, device } = setup();

    expect(await device.getColor(0)).toEqual(distinctColor(0));
    expect(transport.reads.map((r) => r.reportId)).toEqual([FeatureReportId.SetFirst]);
  });

  it('rejects instead of returning undefined components when the reply is truncated', async () => {
    const { device } = setup((reportId, length) =>
      deviceReply(reportId, length).subarray(0, length - 2),
    );

    await expect(device.getColor(7)).rejects.toBeInstanceOf(Error);
  });
});

describe('getColors', () => {
  it('exposes all 24 GRB bytes of an 8-pixel read', async () => {
    const { device } = setup();

    expect([...(await device.getColors(8))]).toEqual(toGrb(distinctColors(8)));
  });

  it('returns the whole tier, padding pixels included, for a smaller request', async () => {
    const { device } = setup();

    expect([...(await device.getColors(5))]).toEqual(toGrb(distinctColors(8)));
  });
});
