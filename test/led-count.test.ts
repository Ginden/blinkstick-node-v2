import { describe, it, expect, beforeEach } from 'vitest';
import { Buffer } from 'node:buffer';
import { ComplexFrame } from '../src/animations/frame/complex-frame';
import type { RgbTuple } from '../src/types';
import { FakeBlinkStick, RecordingTransport, flexInfo } from './helpers/runner-fake-transport';

const threeColors: RgbTuple[] = [
  [10, 20, 30],
  [40, 50, 60],
  [70, 80, 90],
];
// GRB order, as sent over the wire
const threeColorsGrb = [20, 10, 30, 50, 40, 60, 80, 70, 90];

describe('LED count changes', () => {
  let transport: RecordingTransport;
  let stick: FakeBlinkStick;

  beforeEach(() => {
    transport = new RecordingTransport();
    stick = new FakeBlinkStick(transport);
  });

  it('runner obtained at 32 LEDs accepts a 3-colour frame after local override and writes 3 LEDs', async () => {
    expect(stick.ledCount).toBe(32);
    const runner = stick.animation!;

    stick.ledCount = 3;
    expect(runner.ledCount).toBe(3);
    await runner.run([[new ComplexFrame(threeColors, 16)]]);

    const [report] = transport.bulkWrites();
    expect(report[0]).toBe(0x06); // "set 8 pixels" report: topology fits in the smallest report
    expect([...report.subarray(2, 2 + 9)]).toEqual(threeColorsGrb);
  });

  it('group obtained before loadLedCountFromDevice() writes with the loaded LED count', async () => {
    const group = stick.leds();
    transport.reports.set(0x81, Buffer.from([0x81, 3]));

    await stick.loadLedCountFromDevice();
    await group.setColor([255, 0, 0]);

    expect(stick.ledCount).toBe(3);
    const [report] = transport.bulkWrites();
    expect(report[0]).toBe(0x06);
    expect([...report.subarray(2, 2 + 12)]).toEqual([0, 255, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0]);
  });

  it('rejects a fractional local override and keeps the previous count', () => {
    expect(() => {
      stick.ledCount = 2.5;
    }).toThrow();
    expect(stick.ledCount).toBe(32);
  });

  it('rejects a fractional persistent count before writing to the device', async () => {
    await expect(stick.setLedCountAtDevice(1.5)).rejects.toThrow();
    expect(transport.sent).toEqual([]);
    expect(stick.ledCount).toBe(32);
  });

  it('stores the written integer locally after a successful persistent write', async () => {
    await stick.setLedCountAtDevice(5);
    expect(transport.sent).toEqual([Buffer.from([0x81, 5])]);
    expect(stick.ledCount).toBe(5);
  });

  it('keeps the previous count when the persistent write fails', async () => {
    transport.failNextWrite = new Error('USB gone');
    await expect(stick.setLedCountAtDevice(5)).rejects.toThrow('USB gone');
    expect(stick.ledCount).toBe(32);
  });

  it('keeps 0 as the "unknown count" state, without an animation runner', () => {
    const unknown = new FakeBlinkStick(
      new RecordingTransport({ ...flexInfo, product: 'Mystery', release: 0x999 }),
    );
    expect(unknown.ledCount).toBe(0);
    expect(unknown.animation).toBeNull();

    unknown.ledCount = 4;
    expect(unknown.animation?.ledCount).toBe(4);

    unknown.ledCount = 0;
    expect(unknown.animation).toBeNull();
  });
});
