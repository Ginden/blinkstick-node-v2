import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeHidDevice } from '../../../../test/fakes/fake-hid';
import { createNodeHidMock } from '../../../../test/fakes/node-hid-mock';
import { findByIdAsync, findFirstAsync, findFirstSync } from './find-first';
import { encodeIdReport } from '../../../core/id-manager';

const bus = vi.hoisted(() => ({ devices: [] as FakeHidDevice[] }));

vi.mock('node-hid', () => createNodeHidMock(bus));

afterEach(() => {
  bus.devices = [];
});

function deviceWithId(serial: string, id: string | null) {
  const device = FakeHidDevice.withSerial(serial);
  if (id) {
    device.store(encodeIdReport(Buffer.from(id, 'hex')));
  }
  return device;
}

describe('findByIdAsync', () => {
  it('returns the device holding the stored ID and closes the others', async () => {
    const other = deviceWithId('BS000001-3.0', 'ffeeddccbbaa99887766554433221100');
    const target = deviceWithId('BS000002-3.0', '44112233445566778899aabbccddeeff');
    bus.devices = [other, target];

    const found = await findByIdAsync('44112233445566778899aabbccddeeff');

    expect(found?.serial).toBe('BS000002-3.0');
    expect(other.openHandles).toBe(0);
    expect(target.openHandles).toBe(1);
    await found?.close();
  });

  it('returns null without writing when no device holds the ID', async () => {
    const blank = deviceWithId('BS000001-3.0', null);
    bus.devices = [blank];

    expect(await findByIdAsync('00112233445566778899aabbccddeeff')).toBeNull();
    expect(blank.writes).toHaveLength(0);
    expect(blank.openHandles).toBe(0);
  });
});

describe('findFirstSync', () => {
  it('opens only the first matching device', async () => {
    const first = FakeHidDevice.withSerial('BS000001-3.0');
    const second = FakeHidDevice.withSerial('BS000002-3.0');
    bus.devices = [first, second];

    const found = findFirstSync();

    expect(found?.serial).toBe('BS000001-3.0');
    expect(second.openCount).toBe(0);
    await found?.close();
  });

  it('returns a usable first device even if a later one cannot be opened', async () => {
    const first = deviceWithId('BS000001-3.0', '00112233445566778899aabbccddeeff');
    const broken = FakeHidDevice.withSerial('BS000002-3.0');
    broken.openError = new Error('could not open HID device');
    bus.devices = [first, broken];

    const found = findFirstSync();

    expect(await found?.id.getId()).toBe('00112233445566778899aabbccddeeff');
    await found?.close();
  });

  it('returns null when no BlinkStick is attached', () => {
    expect(findFirstSync()).toBeNull();
  });
});

describe('failed metadata or ID reads', () => {
  it('closes the device and propagates the error when device info cannot be read', async () => {
    const device = FakeHidDevice.withSerial('BS000001-3.0');
    const infoError = new Error('HID read failed');
    device.getDeviceInfoError = infoError;
    bus.devices = [device];

    await expect(findFirstAsync()).rejects.toBe(infoError);
    expect(device.openHandles).toBe(0);
  });

  it('closes the candidate and propagates the error when its ID cannot be read', async () => {
    const device = FakeHidDevice.withSerial('BS000001-3.0');
    const readError = new Error('HID read failed');
    device.getFeatureReportError = readError;
    bus.devices = [device];

    await expect(findByIdAsync('00112233445566778899aabbccddeeff')).rejects.toBe(readError);
    expect(device.openHandles).toBe(0);
  });
});
