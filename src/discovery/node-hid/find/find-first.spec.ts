import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeHidDevice } from '../../../../test/fakes/fake-hid';
import { createNodeHidMock } from '../../../../test/fakes/node-hid-mock';
import { findByIdAsync } from './find-first';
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
