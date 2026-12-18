import usb, { HID } from 'node-hid';
import { findRawDevicesSync, findRawDevicesAsync } from './find-raw-devices';
import { createBlinkstickAsync } from '../create/create-blinkstick-async';
import { BlinkstickSync } from '../../../core/versions/blinkstick.sync';
import { BlinkstickAsync } from '../../../core';
import { openHidSync } from '../create/create-blinkstick-sync';
import { acquireAll, closeAndRethrowSync } from '../../acquire';

/**
 * @summary A filter function for Node-HID devices.
 */
export type NodeHidFilterFunction = (device: usb.Device) => boolean;

/**
 * @summary Find BlinkSticks using a filter, using synchronous USB device enumeration.
 * @remarks If any device fails to open, the ones already opened are closed before the error propagates.
 * @category Discovery
 */
export function findBlinkSticksSync(filter: NodeHidFilterFunction = () => true): BlinkstickSync[] {
  const handles: HID[] = [];
  try {
    for (const device of findRawDevicesSync().filter(filter)) {
      handles.push(openHidSync(device));
    }
  } catch (err) {
    closeAndRethrowSync(err, handles);
  }
  return handles.map((hidDevice) => new BlinkstickSync(hidDevice));
}

/**
 * @deprecated Use proper named export findBlinkSticksSync instead.
 */
export { findBlinkSticksSync as findBlinkSticks };

/**
 * @summary Find BlinkSticks using a filter, using asynchronous USB device enumeration.
 * @remarks If any device fails to open, every device opened by this call is closed before the error propagates.
 * @param filter
 * @category Discovery
 */
export async function findBlinkSticksAsync(
  filter: NodeHidFilterFunction = () => true,
): Promise<BlinkstickAsync[]> {
  const devices = await findRawDevicesAsync();

  return acquireAll(devices.filter(filter).map((device) => createBlinkstickAsync(device)));
}
