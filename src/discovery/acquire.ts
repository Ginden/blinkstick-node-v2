type Closable = { close(): unknown };

function combine(failures: unknown[], cleanupErrors: unknown[], message: string): unknown {
  if (failures.length === 1 && cleanupErrors.length === 0) {
    return failures[0];
  }
  return new AggregateError([...failures, ...cleanupErrors], message);
}

/**
 * Closes resources acquired before `failure`, then throws `failure`.
 * Errors raised while closing are reported alongside it rather than replacing it.
 * @internal
 */
export async function closeAndRethrow(failure: unknown, acquired: Closable[]): Promise<never> {
  const results = await Promise.allSettled(acquired.map(async (r) => r.close()));
  const cleanupErrors = results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
  throw combine([failure], cleanupErrors, 'Discovery failed and some devices could not be closed');
}

/**
 * Synchronous variant of {@link closeAndRethrow}.
 * @internal
 */
export function closeAndRethrowSync(failure: unknown, acquired: { close(): void }[]): never {
  const cleanupErrors: unknown[] = [];
  for (const resource of acquired) {
    try {
      resource.close();
    } catch (err) {
      cleanupErrors.push(err);
    }
  }
  throw combine([failure], cleanupErrors, 'Discovery failed and some devices could not be closed');
}

/**
 * Waits for every acquisition to settle. If all succeed, returns the acquired resources in order.
 * Otherwise closes the ones that succeeded (including those finishing after a sibling failed) and throws.
 * @internal
 */
export async function acquireAll<T extends Closable>(acquisitions: Promise<T>[]): Promise<T[]> {
  const results = await Promise.allSettled(acquisitions);
  const acquired = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  const failures = results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
  if (failures.length === 0) {
    return acquired;
  }
  const closed = await Promise.allSettled(acquired.map(async (r) => r.close()));
  const cleanupErrors = closed.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
  throw combine(failures, cleanupErrors, 'Failed to open some devices during discovery');
}
