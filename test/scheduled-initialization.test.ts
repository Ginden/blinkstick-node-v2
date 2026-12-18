import { describe, it, expect, beforeEach } from 'vitest';
import { BlinkstickSync } from '../src/core/versions/blinkstick.sync';
import { createSyncStick, deferred, flushPromises } from './helpers/runner-fake-transport';

const SET_MODE = 'setMode';
const GET_LED_COUNT = 'getLedCount';
const COLOR_IO = 'color-io';

/**
 * Classifies raw fake-HID log entries: configuration reports by name, every other feature report as color I/O.
 * Steps' own markers are kept as-is.
 */
function classify(log: string[]) {
  return log.map((entry) => {
    if (entry === 'send:4') return SET_MODE;
    if (entry === 'get:129') return GET_LED_COUNT;
    if (entry.startsWith('send:') || entry.startsWith('get:')) return COLOR_IO;
    return entry;
  });
}

describe('BlinkstickSync scheduled initialization', () => {
  let log: string[];
  let stick: BlinkstickSync;

  beforeEach(() => {
    log = [];
    stick = createSyncStick(log);
  });

  it('runs every queued step once, in order, before any concurrent color I/O', async () => {
    const configStep = deferred();
    stick
      .schedule(async (b) => {
        log.push('step1:start');
        await configStep.promise;
        await b.setMode(2);
        log.push('step1:end');
      })
      .schedule(async (b) => {
        log.push('step2:start');
        await b.loadLedCountFromDevice();
        log.push('step2:end');
      });

    const io = Promise.all([
      stick.setColor('red'),
      stick.getColor(),
      stick.setColors(0, [1, 2, 3]),
      stick.getColors(1),
    ]);
    await flushPromises();
    expect(log).toEqual(['step1:start']);

    configStep.resolve();
    await io;

    expect(classify(log)).toEqual([
      'step1:start',
      SET_MODE,
      'step1:end',
      'step2:start',
      GET_LED_COUNT,
      'step2:end',
      COLOR_IO,
      COLOR_IO,
      COLOR_IO,
      COLOR_IO,
    ]);
  });

  it('rejects waiting color calls with the initialization error before any color I/O', async () => {
    const configStep = deferred();
    const failure = new Error('mode change failed');
    stick
      .schedule(async () => {
        log.push('step1:start');
        await configStep.promise;
      })
      .schedule(() => {
        log.push('step2');
      });

    const write = stick.setColor('red');
    const read = stick.getColor();
    configStep.reject(failure);

    await expect(write).rejects.toBe(failure);
    await expect(read).rejects.toBe(failure);
    expect(log).toEqual(['step1:start']);
  });

  it('after a failed step, the next color call runs the remaining steps without retrying the failed one', async () => {
    stick
      .schedule(() => {
        log.push('failing step');
        throw new Error('nope');
      })
      .schedule(() => {
        log.push('step2');
      });
    await expect(stick.setColor('red')).rejects.toThrow('nope');

    await stick.setColor('red');

    expect(classify(log)).toEqual(['failing step', 'step2', COLOR_IO]);
  });

  it('completes the documented setMode() + loadLedCountFromDevice() chain', async () => {
    stick.schedule((b) => b.setMode(2)).schedule((b) => b.loadLedCountFromDevice());

    await stick.setColor('blue');

    expect(classify(log)).toEqual([SET_MODE, GET_LED_COUNT, COLOR_IO]);
    expect(stick.ledCount).toBe(3);
  });

  it('lets a step issue color I/O on the device without waiting for itself', async () => {
    stick.schedule(async (b) => {
      await (b as BlinkstickSync).getColor();
      log.push('step done');
    });

    await stick.setColor('blue');

    expect(classify(log)).toEqual([COLOR_IO, 'step done', COLOR_IO]);
  });
});
