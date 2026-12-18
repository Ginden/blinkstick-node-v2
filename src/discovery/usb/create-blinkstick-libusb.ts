import { BlinkStickLibUsb } from '../../core/versions/blinkstick-lib-usb';
import { LibUsbTransport } from '../../transport/lib-usb-transport';
import { blinkstickFinalizationRegistry } from '../../core/blinkstick-finalization-registry';
import type { LibUsbDevice } from '../../transport/lib-usb-device';

/**
 * @summary Creates a BlinkStickLibUsb instance from a USB device.
 * @remarks Opens the device. If setup fails, the handle and anything acquired on it are released before the error propagates.
 * @category Discovery
 */
export async function createBlinkstickLibUsb(device: LibUsbDevice): Promise<BlinkStickLibUsb> {
  const transport = await LibUsbTransport.open(device);
  const blinkstick = new BlinkStickLibUsb(transport);

  blinkstickFinalizationRegistry.register(blinkstick, transport, blinkstick);

  return blinkstick;
}
