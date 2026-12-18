import type { Buffer } from 'node:buffer';

/**
 * @summary Subset of the `usb` package's `Interface` used by {@link LibUsbTransport}.
 * @remarks Declared structurally so that the published typings do not depend on the optional `usb` package.
 * @category Adapters
 */
export interface LibUsbInterface {
  isKernelDriverActive(): boolean;
  detachKernelDriver(): void;
  attachKernelDriver(): void;
  claim(): void;
  release(closeEndpoints?: boolean, callback?: (error?: Error) => void): void;
}

/**
 * @summary Subset of the `usb` package's `Device` used by {@link LibUsbTransport}.
 * @remarks Declared structurally so that the published typings do not depend on the optional `usb` package
 * (and its WebUSB ambient types). Any `Device` returned by `usb` is assignable to it.
 * @category Adapters
 */
export interface LibUsbDevice {
  readonly deviceDescriptor: {
    readonly idVendor: number;
    readonly idProduct: number;
    readonly bcdDevice: number;
    readonly iManufacturer: number;
    readonly iProduct: number;
    readonly iSerialNumber: number;
  };
  readonly interfaces: LibUsbInterface[] | undefined;
  open(defaultConfig?: boolean): void;
  close(): void;
  getStringDescriptor(descIndex: number, callback: (error?: Error, value?: string) => void): void;
  controlTransfer(
    bmRequestType: number,
    bRequest: number,
    wValue: number,
    wIndex: number,
    dataOrLength: number | Buffer,
    callback?: (error: Error | undefined, buffer: Buffer | number | undefined) => void,
  ): unknown;
}
