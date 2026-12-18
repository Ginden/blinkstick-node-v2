import type { FakeHidDevice } from './fake-hid';

/**
 * Builds a replacement for the `node-hid` module backed by a list of {@link FakeHidDevice}s.
 * Use with `vi.mock('node-hid', () => createNodeHidMock(bus))`.
 */
export function createNodeHidMock(bus: { devices: FakeHidDevice[] }) {
  const byPath = (path: string) => {
    const device = bus.devices.find((d) => d.info.path === path);
    if (!device) {
      throw new Error(`No HID device at ${path}`);
    }
    return device;
  };

  const devices = () => bus.devices.map((d) => d.info);
  const devicesAsync = async () => devices();
  const HID = function HID(path: string) {
    return byPath(path).openSync().asHidSync();
  };
  const HIDAsync = {
    open: async (path: string) => byPath(path).openAsync(),
  };

  const api = { devices, devicesAsync, HID, HIDAsync };
  return { ...api, default: api };
}
