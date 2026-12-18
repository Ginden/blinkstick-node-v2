import type { RgbTuple } from '@ginden/blinkstick-v2';
import * as dgram from 'node:dgram';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';

/**
 * The part of a BlinkStick used by the listener. Any `BlinkStick` instance satisfies it.
 */
export interface LedTarget {
  leds(): { setColor(color: RgbTuple): Promise<unknown> };
  setColors(channel: 0, data: Buffer): Promise<unknown>;
}

export type LedFrame =
  /** 3-byte datagram: one color for every LED. */
  | { kind: 'single'; rgb: RgbTuple }
  /** 3*n-byte datagram: one color per LED, sent as-is. */
  | { kind: 'multi'; data: Buffer };

/**
 * Interprets a raw UDP datagram from HyperHDR/Hyperion. Returns `null` for malformed datagrams.
 */
export function parseFrame(msg: Buffer): LedFrame | null {
  if (msg.length === 3) {
    return { kind: 'single', rgb: [msg[0], msg[1], msg[2]] };
  }
  if (msg.length > 0 && msg.length % 3 === 0) {
    return { kind: 'multi', data: msg };
  }
  return null;
}

async function writeFrame(device: LedTarget, frame: LedFrame): Promise<void> {
  if (frame.kind === 'single') {
    await device.leds().setColor(frame.rgb);
  } else {
    await device.setColors(0, frame.data);
  }
}

/**
 * Serializes writes to a single device and bounds pending work.
 *
 * At most one write is in flight. While it runs, only the newest submitted frame is kept;
 * older pending frames are dropped, so the LEDs catch up with the live picture instead of
 * replaying a backlog. A failed write is reported through `onError`, the failed frame is
 * dropped, and the next submitted frame is written normally.
 */
export class LatestFrameWriter {
  #pending: LedFrame | null = null;
  #busy = false;
  #idle: Promise<void> = Promise.resolve();
  readonly #device: LedTarget;
  readonly #onError: (error: unknown, frame: LedFrame) => void;

  // No parameter properties: `node --experimental-strip-types` only supports erasable syntax.
  constructor(device: LedTarget, onError: (error: unknown, frame: LedFrame) => void) {
    this.#device = device;
    this.#onError = onError;
  }

  submit(frame: LedFrame): void {
    this.#pending = frame;
    if (this.#busy) {
      return;
    }
    this.#busy = true;
    this.#idle = this.#drain();
  }

  /** Resolves once no write is in flight and nothing is pending. */
  whenIdle(): Promise<void> {
    return this.#idle;
  }

  async #drain(): Promise<void> {
    try {
      while (this.#pending) {
        const frame = this.#pending;
        this.#pending = null;
        try {
          await writeFrame(this.#device, frame);
        } catch (error) {
          this.#onError(error, frame);
        }
      }
    } finally {
      this.#busy = false;
    }
  }
}

export type DeviceListenerOptions = {
  device: LedTarget;
  /** Human-readable device identifier used in log messages. */
  label: string;
  /** UDP port, `0` lets the OS pick one. */
  port: number;
  /** Interface to bind to. Defaults to loopback, so only local processes can drive the LEDs. */
  host?: string;
  onWriteError?: (error: unknown, frame: LedFrame) => void;
  onMalformed?: (msg: Buffer) => void;
};

export type DeviceListener = {
  address: AddressInfo;
  writer: LatestFrameWriter;
  close(): Promise<void>;
};

/**
 * Starts a UDP listener driving one device. Resolves once the socket is bound.
 */
export async function startDeviceListener({
  device,
  label,
  port,
  host = '127.0.0.1',
  onWriteError = (error) =>
    console.error(`[Error] Write to device ${label} failed, frame dropped:`, error),
  onMalformed = (msg) =>
    console.warn(`Malformed UDP packet received on device ${label}: ${msg.toString('hex')}`),
}: DeviceListenerOptions): Promise<DeviceListener> {
  const writer = new LatestFrameWriter(device, onWriteError);
  const socket = dgram.createSocket('udp4');
  socket.on('message', (msg) => {
    const frame = parseFrame(msg);
    if (frame) {
      writer.submit(frame);
    } else {
      onMalformed(msg);
    }
  });
  socket.bind({ port, address: host });
  await once(socket, 'listening');
  return {
    address: socket.address(),
    writer,
    async close() {
      await new Promise<void>((resolve) => socket.close(() => resolve()));
      await writer.whenIdle();
    },
  };
}
