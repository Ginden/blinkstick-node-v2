import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeLibUsbDevice } from '../../../test/fakes/fake-libusb';
import { findAll } from './find-all';
import type { BlinkStickLibUsb } from '../../core/versions/blinkstick-lib-usb';
import type { MinimalDeviceInfo } from '../../transport';

const bus = vi.hoisted(() => ({ devices: [] as unknown[] }));

vi.mock('./get-lib-usb', () => ({
  getLibUsb: () => ({ getDeviceList: () => bus.devices }),
}));

const opened: BlinkStickLibUsb[] = [];

async function discover(...args: Parameters<typeof findAll>) {
  const found = await findAll(...args);
  opened.push(...found);
  return found;
}

afterEach(async () => {
  await Promise.all(opened.splice(0).map((b) => b.close()));
  bus.devices = [];
});

describe('usb.findAll', () => {
  it('returns only BlinkSticks and never opens an unrelated device', async () => {
    const keyboard = new FakeLibUsbDevice({
      vendorId: 0x046d,
      productId: 0xc31c,
      openError: new Error('LIBUSB_ERROR_ACCESS'),
    });
    const stick = new FakeLibUsbDevice({ serialNumber: 'BS000001-3.0' });
    bus.devices = [keyboard, stick];

    const found = await discover();

    expect(found.map((b) => b.serial)).toEqual(['BS000001-3.0']);
    expect(keyboard.openCount).toBe(0);
  });

  it('does not pass non-BlinkStick devices to a predicate that accepts everything', async () => {
    const sameVendor = new FakeLibUsbDevice({ productId: 0x0001, serialNumber: 'OTHER-1' });
    const sameProduct = new FakeLibUsbDevice({ vendorId: 0x1234, serialNumber: 'OTHER-2' });
    const stick = new FakeLibUsbDevice({ serialNumber: 'BS000002-3.0' });
    bus.devices = [sameVendor, sameProduct, stick];
    const seen: MinimalDeviceInfo[] = [];

    const found = await discover((info) => {
      seen.push(info);
      return true;
    });

    expect(found.map((b) => b.serial)).toEqual(['BS000002-3.0']);
    expect(seen.map((i) => i.serialNumber)).toEqual(['BS000002-3.0']);
    expect(sameVendor.openCount + sameProduct.openCount).toBe(0);
  });

  it('selects the requested model with a named filter', async () => {
    const nano = new FakeLibUsbDevice({
      product: 'BlinkStick Nano',
      release: 0x202,
      serialNumber: 'BS000003-3.0',
    });
    const strip = new FakeLibUsbDevice({
      product: 'BlinkStick Strip',
      serialNumber: 'BS000004-3.0',
    });
    bus.devices = [nano, strip];

    const found = await discover('BlinkStick Strip');

    expect(found.map((b) => b.serial)).toEqual(['BS000004-3.0']);
    expect(nano.isOpen).toBe(false);
  });

  it('returns an empty list when the bus has no BlinkSticks', async () => {
    bus.devices = [new FakeLibUsbDevice({ vendorId: 0x046d, productId: 0xc31c })];

    expect(await discover()).toEqual([]);
  });

  it('closes BlinkSticks already opened when another one fails to open', async () => {
    const healthy = new FakeLibUsbDevice({ serialNumber: 'BS000005-3.0', kernelDrivers: [true] });
    const busy = new FakeLibUsbDevice({ serialNumber: 'BS000006-3.0' });
    const claimError = new Error('LIBUSB_ERROR_BUSY');
    busy.allInterfaces[0].claimError = claimError;
    bus.devices = [healthy, busy];

    await expect(discover()).rejects.toBe(claimError);

    expect(healthy.isOpen).toBe(false);
    expect(healthy.allInterfaces[0].claimed).toBe(false);
    expect(healthy.allInterfaces[0].kernelDriverActive).toBe(true);
    expect(busy.isOpen).toBe(false);
  });
});
