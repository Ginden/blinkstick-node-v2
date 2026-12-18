import { scheduler } from 'node:timers/promises';

/**
 * Calls `fn` up to `maxAttempts` times, until it resolves.
 *
 * `maxAttempts` counts total attempts, not retries after the first one: `1` means "try once, never retry".
 * It must be a positive integer; anything else throws a `RangeError` before `fn` is called.
 *
 * Between attempts, `wait(n)` is awaited, where `n` is the zero-based number of the attempt that just failed.
 * There is no wait after the final attempt. Default delays are 0 (yield), 10, 40, 90, 160, ... ms.
 *
 * When every attempt fails, the error from the first attempt is rethrown, decorated with `errorData`,
 * the number of `attempts` made and a `syntheticStack` pointing at the caller.
 */
export async function retryNTimes<V>(
  maxAttempts: number,
  fn: () => Promise<V>,
  errorData?: Record<string, unknown>,
  wait: (n: number) => Promise<void> = (n: number) =>
    n === 0 ? scheduler.yield() : scheduler.wait(10 * n ** 2),
): Promise<V> {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new RangeError(`Attempt count must be a positive integer, got ${maxAttempts}`);
  }
  let error: unknown = undefined;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      await wait(attempt - 1);
    }
    try {
      return await fn();
    } catch (ex) {
      if (attempt === 0) {
        error = ex;
      }
    }
  }
  const syntheticError = new Error(`Failed after ${maxAttempts} attempts`);
  Error.captureStackTrace(syntheticError, retryNTimes);
  const errorObject =
    typeof error === 'object' && error !== null
      ? error
      : Object.assign(new Error(String(error)), { cause: error });
  throw Object.assign(errorObject, {
    syntheticStack: syntheticError.stack,
    attempts: maxAttempts,
    ...errorData,
  });
}
