import { BlinkStick } from '../blinkstick';
import { type HID } from 'node-hid';
import { NodeHidSyncTransport } from '../../transport';
import { LimitedBlinkStick } from '../schedulable-operations';
import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * @summary Synchronous version of BlinkStick class using `node-hid` for smoother migration from old API.
 * @category Implementation details
 */
export class BlinkstickSync extends BlinkStick<NodeHidSyncTransport> {
  public readonly isSync = true;

  protected scheduledOperations: ((device: LimitedBlinkStick<BlinkstickSync>) => unknown)[] = [];

  /**
   * Initialization currently draining {@link scheduledOperations}, shared by every color read/write waiting on it.
   */
  private initialization: Promise<void> | null = null;

  /**
   * Marks async contexts that run inside a scheduled operation, so color I/O issued from a callback
   * does not wait for the initialization it is part of.
   */
  private readonly insideInitialization = new AsyncLocalStorage<true>();

  constructor(device: HID) {
    super(new NodeHidSyncTransport(device));
  }

  /**
   * Schedules an operation to be executed before the next color read or write.
   *
   * Operations run one at a time, in the order they were scheduled, and each one runs once.
   * Concurrent color calls (`setColor`, `getColor`, `setColors`, `getColors` and everything built on them)
   * share the same in-progress initialization and issue their I/O only after all queued operations finished.
   * Operations may schedule further operations; these run within the same initialization.
   *
   * If an operation throws or rejects, the initialization stops: every color call waiting on it rejects with
   * that error without touching the device. The failed operation is discarded (it is not retried); operations
   * scheduled after it stay queued and run, in order, before the next color call.
   *
   * @param fn
   */
  public schedule(fn: (device: LimitedBlinkStick<BlinkstickSync>) => unknown): this {
    this.scheduledOperations.push(fn);
    return this;
  }

  private runScheduledOperations(): Promise<void> {
    if (this.insideInitialization.getStore()) {
      return Promise.resolve();
    }
    if (this.initialization) {
      return this.initialization;
    }
    if (this.scheduledOperations.length === 0) {
      return Promise.resolve();
    }
    const initialization = this.insideInitialization
      .run(true, () => this.drainScheduledOperations())
      .finally(() => {
        this.initialization = null;
      });
    this.initialization = initialization;
    return initialization;
  }

  private async drainScheduledOperations() {
    while (this.scheduledOperations.length > 0) {
      const operation = this.scheduledOperations.shift()!;
      await operation(this);
    }
  }

  /**
   * @ignore
   */
  async setColor(...args: Parameters<BlinkStick['setColor']>) {
    await this.runScheduledOperations();
    return super.setColor(...args);
  }

  /**
   * @ignore
   */
  async getColor(...args: Parameters<BlinkStick['getColor']>) {
    await this.runScheduledOperations();
    return super.getColor(...args);
  }

  /**
   * @ignore
   */
  async getColors(...args: Parameters<BlinkStick['getColors']>) {
    await this.runScheduledOperations();

    return super.getColors(...args);
  }

  /**
   * @ignore
   */
  async setColors(...args: Parameters<BlinkStick['setColors']>) {
    await this.runScheduledOperations();
    return super.setColors(...args);
  }
}
