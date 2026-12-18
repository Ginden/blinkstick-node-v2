import { afterEach, describe, expect, it, vi } from 'vitest';
import { setImmediate as nextMacrotask } from 'node:timers/promises';
import { FakeHidDevice } from '../../../../test/fakes/fake-hid';
import { createNodeHidMock } from '../../../../test/fakes/node-hid-mock';
import { findBlinkSticksAsync, findBlinkSticksSync } from './find-blink-sticks';

const bus = vi.hoisted(() => ({ devices: [] as FakeHidDevice[] }));

vi.mock('node-hid', () => createNodeHidMock(bus));

afterEach(() => {
  bus.devices = [];
});

function brokenDevice(serial: string) {
  const device = FakeHidDevice.withSerial(serial);
  device.openError = new Error(`cannot open ${serial}`);
  return device;
}

describe('findBlinkSticksSync', () => {
  it('closes devices opened before a failing sibling and propagates its error', () => {
    const opened = FakeHidDevice.withSerial('BS000001-3.0');
    const broken = brokenDevice('BS000002-3.0');
    bus.devices = [opened, broken, FakeHidDevice.withSerial('BS000003-3.0')];

    expect(() => findBlinkSticksSync()).toThrow(broken.openError!);
    expect(bus.devices.map((d) => d.openHandles)).toEqual([0, 0, 0]);
  });

  it('returns every matching device open and usable', async () => {
    bus.devices = [
      FakeHidDevice.withSerial('BS000001-3.0'),
      FakeHidDevice.withSerial('BS000002-3.0'),
    ];

    const found = findBlinkSticksSync();

    expect(await Promise.all(found.map((b) => b.id.getId()))).toEqual([null, null]);
    await Promise.all(found.map((b) => b.close()));
  });
});

describe('findBlinkSticksAsync', () => {
  it('closes every opened device, including one finishing after a sibling failed', async () => {
    const late = FakeHidDevice.withSerial('BS000001-3.0');
    let openLate!: () => void;
    late.openGate = new Promise((resolve) => (openLate = resolve));
    const broken = brokenDevice('BS000002-3.0');
    const prompt = FakeHidDevice.withSerial('BS000003-3.0');
    bus.devices = [late, broken, prompt];
    setImmediate(() => openLate());

    await expect(findBlinkSticksAsync()).rejects.toBe(broken.openError);
    await nextMacrotask();

    expect(late.openCount).toBe(1);
    expect(prompt.openCount).toBe(1);
    expect(bus.devices.map((d) => d.openHandles)).toEqual([0, 0, 0]);
  });

  it('returns every matching device open and usable', async () => {
    bus.devices = [
      FakeHidDevice.withSerial('BS000001-3.0'),
      FakeHidDevice.withSerial('BS000002-3.0'),
    ];

    const found = await findBlinkSticksAsync();

    expect(found.map((b) => b.serial)).toEqual(['BS000001-3.0', 'BS000002-3.0']);
    expect(await Promise.all(found.map((b) => b.id.getId()))).toEqual([null, null]);
    await Promise.all(found.map((b) => b.close()));
  });
});
