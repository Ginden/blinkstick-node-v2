import { findFirstAsync } from '@ginden/blinkstick-v2';

// Find the first connected device (resolves to `null` if none is connected)
const blinkstick = await findFirstAsync();
if (!blinkstick) {
  throw new Error('No BlinkStick found');
}

// Make the LED pulse between black ↔ purple for ~1 s.
// The promise resolves with `undefined` once the pulse is finished.
await blinkstick.pulse('purple');

await blinkstick.close();
