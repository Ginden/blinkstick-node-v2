import { MinimalDevice } from './create-blinkstick-async';
import { HID } from 'node-hid';
import { BlinkstickSync } from '../../../core/versions/blinkstick.sync';

/**
 * @summary Creates a BlinkStickSync instance from a USB device.
 * @category Discovery
 */
export function createBlinkstickSync(device: MinimalDevice) {
  return new BlinkstickSync(openHidSync(device));
}

/**
 * Opens a synchronous node-hid handle for a device.
 * @internal
 */
export function openHidSync(device: MinimalDevice): HID {
  return device.path ? new HID(device.path) : new HID(device.vendorId, device.productId);
}
