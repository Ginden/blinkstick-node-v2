import { findFirstAsync } from '@ginden/blinkstick-v2';

const blinkstick = await findFirstAsync();
if (!blinkstick) {
  throw new Error('No BlinkStick found');
}

blinkstick.ledCount = 42;

await blinkstick.setLedCountAtDevice(42);
await blinkstick.loadLedCountFromDevice();

await blinkstick.close();
