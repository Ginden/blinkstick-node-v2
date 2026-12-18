import { describe, expect, it } from 'vitest';
import { FakeHidDevice } from '../../test/fakes/fake-hid';
import { BlinkstickAsync } from './versions/blinkstick.async';
import { decodeIdReport, encodeIdReport } from './id-manager';

const marker = Buffer.from('BLINK_ID', 'ascii');

function wrap(device: FakeHidDevice) {
  return new BlinkstickAsync(device.openSync().asHidAsync(), device.info);
}

/** Byte-for-byte what versions <= 3.4.2 wrote: the ID overwrote the last marker byte. */
function legacyReport(id: Buffer) {
  const report = Buffer.alloc(33, 0);
  report[0] = 0x03;
  marker.copy(report, 1);
  id.copy(report, 8);
  return report;
}

describe('DeviceIdManager', () => {
  it.each([
    '00112233445566778899aabbccddeeff',
    '44112233445566778899aabbccddeeff',
    'ffeeddccbbaa99887766554433221100',
  ])('round-trips %s through the device', async (id) => {
    const device = FakeHidDevice.withSerial('BS000001-3.0');

    await wrap(device).id.setId(Buffer.from(id, 'hex'));

    expect(await wrap(device).id.getId()).toBe(id);
    const [written] = device.writes;
    expect(written[0]).toBe(0x03);
    expect(written.subarray(1, 9)).toEqual(marker);
    expect(written).toHaveLength(33);
  });

  it('assigns an ID once and returns it on later getOrCreateId calls', async () => {
    const device = FakeHidDevice.withSerial('BS000001-3.0');

    const first = await wrap(device).id.getOrCreateId();
    const second = await wrap(device).id.getOrCreateId();

    expect(second).toBe(first);
    expect(device.writes).toHaveLength(1);
  });

  it('returns null without writing for a block holding unrelated data', async () => {
    const device = FakeHidDevice.withSerial('BS000001-3.0');
    const userData = Buffer.alloc(33, 0);
    userData[0] = 0x03;
    Buffer.from('my own settings, not an id', 'ascii').copy(userData, 1);
    device.store(userData);

    expect(await wrap(device).id.getId()).toBeNull();
    expect(device.writes).toHaveLength(0);
  });

  it('rejects identifiers of the wrong length', () => {
    expect(() => encodeIdReport(Buffer.alloc(15))).toThrow(Error);
  });
});

describe('decodeIdReport on blocks written by older versions', () => {
  it('returns the originally assigned ID when its first byte is not 0x44', () => {
    const id = '00112233445566778899aabbccddeeff';

    expect(decodeIdReport(legacyReport(Buffer.from(id, 'hex')))).toBe(id);
  });

  it('decodes an ID starting with 0x44 the way older getId() did', () => {
    const id = Buffer.from('44112233445566778899aabbccddeeff', 'hex');

    expect(decodeIdReport(legacyReport(id))).toBe('112233445566778899aabbccddeeff00');
  });

  it('does not mistake a BLINK_I prefix followed by non-zero data for a legacy ID', () => {
    const report = legacyReport(Buffer.from('00112233445566778899aabbccddeeff', 'hex'));
    report[30] = 0x01;

    expect(decodeIdReport(report)).toBeNull();
  });
});
