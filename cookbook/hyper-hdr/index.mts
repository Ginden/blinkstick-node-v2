import { findBlinkSticksAsync } from '@ginden/blinkstick-v2';
import { startDeviceListener } from './listener.mts';

// Device N (in discovery order) listens on FIRST_PORT + N.
const FIRST_PORT = 19444;
// Loopback only: HyperHDR must run on the same machine. Every frame received here drives the LEDs.
const HOST = '127.0.0.1';

const blinkStickDevices = await findBlinkSticksAsync();

for (const [i, device] of blinkStickDevices.entries()) {
  const id = await device.id.getOrCreateId();
  try {
    const deviceDescription = device.deviceDescription;

    if (
      deviceDescription &&
      'variableLedCount' in device.deviceDescription &&
      device.deviceDescription.variableLedCount
    ) {
      // Load LED count to be able to control LEDs for Flex/Pro
      await device.loadLedCountFromDevice();
    }
  } catch (e) {
    console.warn(`[Warning] Failed to load LED count for device ID ${id}:`, e);
  }
  const { address } = await startDeviceListener({
    device,
    label: id,
    host: HOST,
    port: FIRST_PORT + i,
  });
  console.log(
    `Device #${i} (ID ${id}, ${device.ledCount} LEDs) is listening on udp://${address.address}:${address.port}`,
  );
}
