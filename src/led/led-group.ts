import { BlinkstickAny } from '../core/blinkstick';
import { ColorInput } from '../types';
import { colorInputToRgbTuple } from '../utils/colors/color-input-to-rgb-tuple';
import { Buffer } from 'node:buffer';

function prepareBuffer(buffer: Buffer, red: number, green: number, blue: number) {
  for (let i = 0; i < buffer.length; i = (i + 3) | 0) {
    buffer.writeUInt8(green & 0xff, i); // G
    buffer.writeUInt8(red & 0xff, i + 1); // R
    buffer.writeUInt8(blue & 0xff, i + 2); // B
  }
}

/**
 * Class to control a group of LEDs on a Blinkstick device.
 * Currently, it supports only "all LEDs" mode, but it can be extended to support more complex patterns.
 *
 * All LEDs are written in one bulk report on channel 0, which carries at most 64 LEDs.
 * For devices configured with more LEDs (e.g. BlinkStick Pro with its default 192), writes are
 * rejected with a `RangeError` before anything is sent, as the multi-channel mapping is unconfirmed.
 * @category Implementation details
 */
export class LedGroup {
  protected buffer: Buffer;

  constructor(public readonly blinkstick: BlinkstickAny) {
    this.blinkstick = blinkstick;
    this.buffer = Buffer.alloc(blinkstick.ledCount * 3);
  }

  /**
   * Returns the write buffer sized for the device's current LED count.
   * A group obtained before {@link BlinkstickAny.ledCount} changed adapts on its next write
   * instead of writing with the old capacity.
   */
  protected getBuffer(): Buffer {
    const length = this.blinkstick.ledCount * 3;
    if (this.buffer.length !== length) {
      this.buffer = Buffer.alloc(length);
    }
    return this.buffer;
  }

  /**
   * @summary Sets the color of all LEDs
   * @param color
   */
  public async setColor(color: ColorInput) {
    const [r, g, b] = colorInputToRgbTuple(color);
    const buffer = this.getBuffer();
    prepareBuffer(buffer, r, g, b);
    return await this.blinkstick.setColors(0, buffer);
  }

  /**
   * @deprecated
   */
  public async setColorAndForget(color: ColorInput) {
    const [r, g, b] = colorInputToRgbTuple(color);
    const buffer = this.getBuffer();
    prepareBuffer(buffer, r, g, b);
    return await this.blinkstick.setColors(0, buffer);
  }

  /**
   * @summary Turns off all LEDs by setting their color to black (0, 0, 0).
   */
  public async turnOff() {
    return await this.setColor([0, 0, 0]);
  }
}
