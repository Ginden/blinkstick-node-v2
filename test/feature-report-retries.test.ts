import { describe, expect, it } from 'vitest';
import { createRecordingStrip } from './helpers/single-led-recording-transport';

const usbError = () => Object.assign(new Error('LIBUSB_ERROR_PIPE'), { code: 'EPIPE' });

describe('feature report retry counts', () => {
  it('setColor gives up after one attempt when defaultRetryCount is 1', async () => {
    const { stick, transport } = createRecordingStrip();
    stick.defaultRetryCount = 1;
    transport.sendFailures.push(usbError());

    await expect(stick.setColor(1, 2, 3)).rejects.toMatchObject({ code: 'EPIPE' });
    expect(transport.sendAttempts).toBe(1);
    expect(transport.sent).toEqual([]);
  });

  it('an explicit attempt count overrides the default for that call', async () => {
    const { stick, transport } = createRecordingStrip();
    stick.defaultRetryCount = 1;
    transport.sendFailures.push(usbError());

    await stick.setFeatureReport(Buffer.from([1, 9, 8, 7]), 2);
    expect(transport.sendAttempts).toBe(2);
    expect(transport.sent).toEqual([[1, 9, 8, 7]]);
  });

  it('getFeatureReport returns the device data after a transient error', async () => {
    const { stick, transport } = createRecordingStrip();
    transport.setFirstPixel([4, 5, 6]);
    transport.readFailures.push(usbError());

    await expect(stick.getColor()).resolves.toEqual([4, 5, 6]);
    expect(transport.readAttempts).toBe(2);
  });

  it('exhausted writes keep the transport error and report context', async () => {
    const { stick, transport } = createRecordingStrip();
    stick.defaultRetryCount = 2;
    transport.sendFailures.push(usbError(), usbError());

    await expect(stick.setColor(1, 2, 3, { index: 2 })).rejects.toMatchObject({
      code: 'EPIPE',
      reportId: 5,
      attempts: 2,
    });
    expect(transport.sendAttempts).toBe(2);
  });

  it('a zero count is rejected with RangeError for both writes and reads without touching the device', async () => {
    const { stick, transport } = createRecordingStrip();
    stick.defaultRetryCount = 0;

    await expect(stick.setColor(1, 2, 3)).rejects.toThrow(RangeError);
    await expect(stick.getFeatureReport(1, 33)).rejects.toThrow(RangeError);
    expect(transport.sendAttempts).toBe(0);
    expect(transport.readAttempts).toBe(0);
  });
});
