import { describe, expect, it } from 'vitest';
import { FakeLibUsbDevice } from '../../test/fakes/fake-libusb';
import { LibUsbTransport } from './lib-usb-transport';
import { createBlinkstickLibUsb } from '../discovery/usb/create-blinkstick-libusb';

function settledState(promise: Promise<unknown>) {
  const state = { settled: false };
  promise.then(
    () => (state.settled = true),
    () => (state.settled = true),
  );
  return state;
}

describe('LibUsbTransport', () => {
  it('releases only the claimed interface and closes the handle after release completes', async () => {
    const device = new FakeLibUsbDevice({ kernelDrivers: [true, true] });
    const [claimed, other] = device.allInterfaces;
    const transport = await LibUsbTransport.open(device.asDevice());
    claimed.deferRelease = true;

    const closing = transport.close();
    const state = settledState(closing);
    await new Promise((resolve) => setImmediate(resolve));

    expect(state.settled).toBe(false);
    expect(device.isOpen).toBe(true);

    claimed.completeRelease();
    await closing;

    expect(device.log.slice(-3)).toEqual(['release-done:0', 'attach:0', 'close']);
    expect(other.kernelDriverActive).toBe(true);
    expect(device.log).not.toContain('release-start:1');
    expect(device.log).not.toContain('detach:1');
  });

  it('closes the handle and propagates the error when descriptors cannot be read', async () => {
    const descriptorError = new Error('LIBUSB_ERROR_PIPE');
    const device = new FakeLibUsbDevice({ stringDescriptorError: descriptorError });

    await expect(LibUsbTransport.open(device.asDevice())).rejects.toBe(descriptorError);

    expect(device.isOpen).toBe(false);
    expect(device.allInterfaces[0].claimed).toBe(false);
  });

  it('re-attaches the detached driver and closes the handle when claiming fails', async () => {
    const claimError = new Error('LIBUSB_ERROR_BUSY');
    const device = new FakeLibUsbDevice({ kernelDrivers: [true] });
    device.allInterfaces[0].claimError = claimError;

    await expect(LibUsbTransport.open(device.asDevice())).rejects.toBe(claimError);

    expect(device.allInterfaces[0].kernelDriverActive).toBe(true);
    expect(device.isOpen).toBe(false);
  });

  it('reports a release error but still restores the driver and closes the handle', async () => {
    const releaseError = new Error('LIBUSB_ERROR_IO');
    const device = new FakeLibUsbDevice({ kernelDrivers: [true] });
    const transport = await LibUsbTransport.open(device.asDevice());
    device.allInterfaces[0].releaseError = releaseError;

    await expect(transport.close()).rejects.toBe(releaseError);

    expect(device.allInterfaces[0].kernelDriverActive).toBe(true);
    expect(device.isOpen).toBe(false);
  });

  it('does not attach a kernel driver that was absent before the device was acquired', async () => {
    const device = new FakeLibUsbDevice({ kernelDrivers: [false] });
    const transport = await LibUsbTransport.open(device.asDevice());

    await transport.close();

    expect(device.allInterfaces[0].kernelDriverActive).toBe(false);
    expect(device.isOpen).toBe(false);
  });

  it('releases the claim once across repeated close and disposal', async () => {
    const device = new FakeLibUsbDevice({ kernelDrivers: [true] });
    const blinkstick = await createBlinkstickLibUsb(device.asDevice());

    await blinkstick.close();
    await blinkstick[Symbol.asyncDispose]();
    await blinkstick.getTransport().close();

    expect(device.log.filter((e) => e.startsWith('release-start'))).toEqual(['release-start:0']);
    expect(device.log.filter((e) => e.startsWith('attach'))).toEqual(['attach:0']);
    expect(device.log.filter((e) => e === 'close')).toEqual(['close']);
  });
});
