import { BlinkstickAny } from '../core/blinkstick';
import { ColorInput, RgbTuple } from '../types';
import { colorInputToRgbTuple } from '../utils/colors/color-input-to-rgb-tuple';

/**
 * Class to control a single LED on a Blinkstick device.
 * @category Implementation details
 */
export class Led {
  /**
   * Reference to the Blinkstick device that this LED belongs to.
   */
  public readonly blinkstick: BlinkstickAny;
  /**
   * Index of the LED on the Blinkstick device.
   */
  public readonly index: number;

  constructor(blinkstick: BlinkstickAny, index: number) {
    this.blinkstick = blinkstick;
    this.index = index;
  }

  /**
   * Sets the color of this LED.
   * @example
   *     led.setColor(255, 0, 0);
   *     led.setColor('blue');
   *     led.setColor([0, 0, 255]);
   */
  setColor(red: number, green: number, blue: number): Promise<void>;
  setColor(color: ColorInput): Promise<void>;
  setColor(...args: [red: number, green: number, blue: number] | [color: ColorInput]) {
    const [red, green, blue] =
      typeof args[0] === 'number'
        ? (args as [number, number, number])
        : colorInputToRgbTuple(args[0]);
    return this.blinkstick.setColor(red, green, blue, { index: this.index });
  }

  /**
   * Returns RGB tuple representing the current color of the LED.
   */
  getColor(): Promise<RgbTuple> {
    return this.blinkstick.getColor(this.index);
  }

  /**
   * Turns of the LED by setting its color to black (0, 0, 0).
   */
  turnOff() {
    return this.setColor(0, 0, 0);
  }
}
