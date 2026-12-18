/**
 * Manual benchmark of `wave()` generator CPU time (no USB I/O). Not run in CI.
 *
 *   npx ts-node --transpile-only test/bench/wave-benchmark.ts
 *
 * Workload: alternating red/black source frames of 33 ms, 8 LEDs, 17 ms lag.
 * Each source length is warmed up, then timed RUNS times; medians are reported for
 * construction (calling `wave()`), first yield and full traversal (including the first yield).
 */
import { performance } from 'node:perf_hooks';
import { wave } from '../../src/animations/helpers/wave';
import { SimpleFrame } from '../../src/animations/frame/simple-frame';

const LED_COUNT = 8;
const FRAME_MS = 33;
const LAG_MS = 17;
const SOURCE_LENGTHS = [1000, 2000, 4000, 8000];
const WARMUP = 3;
const RUNS = 7;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

function source(length: number): SimpleFrame[] {
  return Array.from(
    { length },
    (_, i) => new SimpleFrame(i % 2 === 0 ? [255, 0, 0] : [0, 0, 0], FRAME_MS),
  );
}

function measure(length: number) {
  const src = source(length);
  const construct: number[] = [];
  const first: number[] = [];
  const full: number[] = [];
  let emittedMs = 0;
  let emittedFrames = 0;
  for (let run = 0; run < WARMUP + RUNS; run++) {
    const t0 = performance.now();
    const iterable = wave(src, { ledCount: LED_COUNT, lagMs: LAG_MS });
    const t1 = performance.now();
    const iterator = iterable[Symbol.iterator]();
    let result = iterator.next();
    const t2 = performance.now();
    emittedMs = 0;
    emittedFrames = 0;
    while (!result.done) {
      emittedMs += result.value.duration;
      emittedFrames += 1;
      result = iterator.next();
    }
    const t3 = performance.now();
    if (run >= WARMUP) {
      construct.push(t1 - t0);
      first.push(t2 - t1);
      full.push(t3 - t1);
    }
  }
  return {
    sourceFrames: length,
    leds: LED_COUNT,
    lagMs: LAG_MS,
    emittedMs,
    emittedFrames,
    constructMs: +median(construct).toFixed(2),
    firstYieldMs: +median(first).toFixed(2),
    traversalMs: +median(full).toFixed(2),
  };
}

console.log(`node ${process.version}, warmup=${WARMUP}, runs=${RUNS} (medians)`);
console.table(SOURCE_LENGTHS.map(measure));
