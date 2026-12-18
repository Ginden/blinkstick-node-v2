import { BlinkStickLibUsb } from '../../core/versions/blinkstick-lib-usb';
import { createDiscoverFilterFn, DiscoveryFilter } from '../discovery-filter';
import { findRawDevices } from './find-raw-devices';
import type { LibUsbDevice } from '../../transport/lib-usb-device';
import { acquireAll } from '../acquire';
import { LibUsbTransport } from '../../transport/lib-usb-transport';
import { createBlinkstickLibUsb } from './create-blinkstick-libusb';

/**
 * @summary Finds all BlinkStick devices using libusb.
 * @remarks Only devices with BlinkStick vendor and product IDs are considered; the filter is applied to them alone,
 * so unrelated USB devices are never opened. If any BlinkStick fails to open, the ones already opened are closed.
 * @category Discovery
 */
export async function findAll(filter: DiscoveryFilter = () => true): Promise<BlinkStickLibUsb[]> {
  const actualFilter = createDiscoverFilterFn(filter);
  const candidates: LibUsbDevice[] = [];
  for (const rawDevice of findRawDevices()) {
    const deviceInfo = await LibUsbTransport.calculateMinimalDeviceInfo(rawDevice);
    if (actualFilter(deviceInfo)) {
      candidates.push(rawDevice);
    }
  }

  return acquireAll(candidates.map((device) => createBlinkstickLibUsb(device)));
}
