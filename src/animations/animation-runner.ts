import type { BlinkstickAny } from '../core/blinkstick';
import type { FrameIterable } from './animation-description';
import { assert } from 'tsafe';
import { combine } from './helpers/combine';
import { SimpleFrame } from './frame/simple-frame';
import { ComplexFrame } from './frame/complex-frame';
import { setTimeout } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import type { Frame } from './frame/frame';
import { convertArrayOfRgbTuplesToBulkSetBuffer } from '../utils/convert-array-of-rgb-tuples-to-bulk-set-buffer';
import { WaitFrame } from './frame/wait-frame';

/**
 * Abort reason used when a run is stopped or replaced on purpose. Runs aborted with it resolve instead of rejecting.
 */
class AnimationStoppedError extends Error {
  name = 'AnimationStoppedError';
}

function noop() {}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

/**
 * Resolves like `promise`, but rejects with `signal.reason` as soon as `signal` is aborted.
 */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    promise.catch(noop);
    return Promise.reject(signal.reason);
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

let warningEverEmitted = false;

/**
 * @summary Class to run animations on a Blinkstick device.
 * @remarks
 * This class is responsible for running animations on a Blinkstick device.
 * It handles the animation loop, applying frames to the device, and managing
 * the animation state.
 *
 * It's bound to a single Blinkstick device and can only run one animation at a time.
 * @category Animation
 */
export class AnimationRunner {
  protected ledGroup;
  protected buffer: Buffer = Buffer.alloc(0);
  /**
   * Abort controller of the run that currently owns the runner, `null` when idle.
   */
  protected current: AbortController | null = null;
  /**
   * Frame write currently in progress (never rejects), `null` when no write is in progress.
   */
  protected inFlightWrite: Promise<void> | null = null;

  protected get isRunning(): boolean {
    return this.current !== null;
  }

  constructor(public readonly blinkstick: BlinkstickAny) {
    this.ledGroup = blinkstick.leds();
  }

  /**
   * Number of LEDs this runner drives. Always equal to the device's current {@link BlinkstickAny.ledCount},
   * so a runner obtained before a count change adapts to the new topology.
   */
  get ledCount(): number {
    return this.blinkstick.ledCount;
  }

  /**
   * Returns the bulk-write buffer, reallocated if the device LED count changed since the last write.
   */
  protected getBuffer(): Buffer {
    const length = this.ledCount * 3;
    if (this.buffer.length !== length) {
      this.buffer = Buffer.alloc(length);
    }
    return this.buffer;
  }

  /**
   * Stops the current animation.
   *
   * The stopped run resolves (it is not treated as an error), no matter whether it was waiting for a frame,
   * writing one or waiting for a frame's duration to pass. The returned promise resolves once a frame write
   * already in progress has settled, so after awaiting it no frame of the stopped run can reach the device.
   */
  stop(): Promise<void> {
    const run = this.current;
    this.current = null;
    run?.abort(new AnimationStoppedError('Animation stopped'));
    return this.waitUntilIdle();
  }

  /**
   * @summary Runs the animation
   *
   * @remarks If the animation is already running, it will throw an error
   *
   * Will wait for the animation to finish before returning. See {@link runNew} for possible outcomes.
   * @param animations
   */
  async run(animations: FrameIterable[], { signal }: { signal?: AbortSignal } = {}) {
    assert(animations.length > 0, 'At least one animation must be provided');
    if (this.isRunning) {
      throw new Error('Animation is already running');
    }
    return this.runNew(animations, { signal });
  }

  /**
   * @summary Will replace the current animation and run the new one, returning immediately
   * @remarks Optional callback is called exactly once when the animation settles (an endless animation may never settle):
   * with `null` when it finished, was stopped or was replaced, or with the error otherwise
   * (caller's `signal` aborted, device failure).
   */
  runAndForget(
    animations: FrameIterable[],
    cb?: (err: Error | null) => unknown,
    { signal }: { signal?: AbortSignal } = {},
  ) {
    void this.runNew(animations, { signal }).then(
      () => cb?.(null),
      (err: Error) => cb?.(err),
    );
  }

  /**
   * @summary Runs the animation, replacing the current one
   *
   * @remarks If the animation is already running, it will be stopped
   *
   * You can pass an optional AbortSignal to cancel the animation at any time.
   *
   * Outcomes:
   * - resolves when all frames were played,
   * - resolves when the run is stopped ({@link stop}, device `stop()`/`close()`, LED count change) or replaced
   *   by another `runNew()`/`runAndForget()`,
   * - rejects with `signal.reason` when the caller's `signal` is aborted,
   * - rejects with the original error when a device write or the frame source fails.
   *
   * Invalid input (e.g. no animations) rejects without affecting the animation that is currently running.
   * A replacement starts writing only after a frame write of the previous run that is already in progress has
   * settled, and the previous run never writes another frame.
   */
  async runNew(animations: FrameIterable[], { signal: userSignal }: { signal?: AbortSignal } = {}) {
    const iterator = combine(...animations)[Symbol.asyncIterator]();

    const run = new AbortController();
    const previous = this.current;
    this.current = run;
    previous?.abort(new AnimationStoppedError('Animation replaced'));

    const signal = userSignal ? AbortSignal.any([run.signal, userSignal]) : run.signal;
    let sumFrameDuration = 0;
    let sumTimeElapsed = 0;
    try {
      for (;;) {
        const next = await untilAborted(iterator.next(), signal);
        if (next.done) {
          break;
        }
        const frame = next.value;
        const t0 = performance.now();
        while (this.inFlightWrite) {
          await this.inFlightWrite;
        }
        // No await between this check and the start of the write: only the owning run can write.
        signal.throwIfAborted();
        await this.writeFrame(frame);
        const timeElapsed = performance.now() - t0;
        const waitTime = Math.max(Math.round(frame.duration - timeElapsed), 0);
        if (waitTime > 0) {
          await setTimeout(waitTime, undefined, { signal });
        }
        if (frame.duration < 16 && !(frame instanceof WaitFrame)) {
          this.emitWarningForShortFrameDuration(frame);
        }
        sumFrameDuration += frame.duration;
        sumTimeElapsed += timeElapsed;
      }
    } catch (err) {
      if (signal.aborted && (err === signal.reason || isAbortError(err))) {
        if (run.signal.aborted && signal.reason === run.signal.reason) {
          // Stopped or replaced on purpose
          return;
        }
        throw signal.reason;
      }
      throw err;
    } finally {
      if (this.current === run) {
        this.current = null;
      }
      iterator.return?.()?.catch(noop);
      console.log(
        `Animation finished. Expected: ${sumFrameDuration | 0}ms, Actual: ${sumTimeElapsed | 0}ms`,
      );
    }
  }

  /**
   * Resolves once no frame write is in progress.
   */
  protected async waitUntilIdle(): Promise<void> {
    while (this.inFlightWrite) {
      await this.inFlightWrite;
    }
  }

  /**
   * Writes a frame to the device, publishing the write as {@link inFlightWrite} for the duration of it.
   */
  protected async writeFrame(frame: Frame): Promise<void> {
    const write =
      frame instanceof SimpleFrame
        ? this.applySimpleFrame(frame)
        : frame instanceof ComplexFrame
          ? this.applyComplexFrame(frame)
          : Promise.resolve();
    const settled = write.then(noop, noop);
    this.inFlightWrite = settled;
    try {
      await write;
    } finally {
      if (this.inFlightWrite === settled) {
        this.inFlightWrite = null;
      }
    }
  }

  protected async applySimpleFrame(frame: SimpleFrame) {
    await this.ledGroup.setColorAndForget(frame.rgb);
  }

  protected async applyComplexFrame(frame: ComplexFrame) {
    assert(this.ledCount === frame.colors.length, 'Frame and LEDs length mismatch');
    await this.blinkstick.setColors(
      0,
      convertArrayOfRgbTuplesToBulkSetBuffer(frame.colors, this.getBuffer()),
    );
  }

  protected emitWarningForShortFrameDuration(frame: Frame) {
    if (warningEverEmitted) return;
    warningEverEmitted = true;
    process.emitWarning(
      `Frame ${frame.constructor.name} duration is too short. It may cause flickering.`,
      {
        code: 'AnimationFrameDurationTooShort',
        detail: `Frame duration should be at least 16ms to avoid flickering. Current duration: ${frame.duration}ms`,
      },
    );
  }
}
