import { describe, expect, it } from 'vitest';
import { retryNTimes } from './retry-n-times';

function failingTimes<V>(failures: number, value: V) {
  let calls = 0;
  const fn = async () => {
    calls++;
    if (calls <= failures) {
      throw new Error(`failure ${calls}`);
    }
    return value;
  };
  return { fn, calls: () => calls };
}

describe('retryNTimes', () => {
  it('returns the result of the first successful attempt after a transient error', async () => {
    const { fn, calls } = failingTimes(1, 'ok');
    await expect(retryNTimes(3, fn, undefined, async () => {})).resolves.toBe('ok');
    expect(calls()).toBe(2);
  });

  it('makes exactly maxAttempts attempts and waits only between them', async () => {
    const { fn, calls } = failingTimes(Infinity, 'never');
    const waits: number[] = [];
    await expect(
      retryNTimes(3, fn, undefined, async (n) => {
        waits.push(n);
      }),
    ).rejects.toThrow(Error);
    expect(calls()).toBe(3);
    expect(waits).toEqual([0, 1]);
  });

  it('does not wait at all when a single attempt fails', async () => {
    const { fn, calls } = failingTimes(Infinity, 'never');
    const waits: number[] = [];
    await expect(
      retryNTimes(1, fn, undefined, async (n) => {
        waits.push(n);
      }),
    ).rejects.toThrow(Error);
    expect(calls()).toBe(1);
    expect(waits).toEqual([]);
  });

  it('rethrows the original error decorated with error data on exhaustion', async () => {
    const original = new Error('LIBUSB_ERROR_PIPE');
    const promise = retryNTimes(
      2,
      async () => {
        throw original;
      },
      { reportId: 5 },
      async () => {},
    );
    await expect(promise).rejects.toBe(original);
    expect(original).toMatchObject({ reportId: 5, attempts: 2 });
  });

  it('wraps a non-object rejection instead of failing with an unrelated TypeError', async () => {
    const promise = retryNTimes(
      1,
      async () => {
        throw 'raw string failure';
      },
      { reportId: 1 },
    );
    await expect(promise).rejects.toMatchObject({ cause: 'raw string failure', reportId: 1 });
  });

  it.each([0, -1, 1.5, NaN])(
    'rejects attempt count %s with RangeError before calling fn',
    async (n) => {
      const { fn, calls } = failingTimes(0, 'ok');
      await expect(retryNTimes(n, fn)).rejects.toThrow(RangeError);
      expect(calls()).toBe(0);
    },
  );
});
