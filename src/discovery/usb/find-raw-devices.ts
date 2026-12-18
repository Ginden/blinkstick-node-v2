import { getLibUsb } from './get-lib-usb';
import { PRODUCT_ID, VENDOR_ID } from '../../consts/consts';
import type { LibUsbDevice } from '../../transport/lib-usb-device';

/**
 * @summary Finds all USB (libusb) devices that match the BlinkStick vendor and product IDs.
 */
export function findRawDevices(): LibUsbDevice[] {
  const libUsb = getLibUsb();
  return libUsb.getDeviceList().filter((d) => {
    return d.deviceDescriptor.idVendor === VENDOR_ID && d.deviceDescriptor.idProduct === PRODUCT_ID;
  });
}
