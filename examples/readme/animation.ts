import { findFirstAsync, Animation } from '@ginden/blinkstick-v2';
import { complexAnimation } from './animation-builder';

const blinkstick = await findFirstAsync();
if (!blinkstick) {
  throw new Error('No BlinkStick found');
}

const animation = Animation.repeat(
  Animation.morphMany(['blue', 'purple', 'red', 'yellow', 'green', 'cyan'], 5000),
  12,
);

// `animation` is `null` for devices with unknown LED count or in inverse mode
const runner = blinkstick.animation;
if (!runner) {
  throw new Error('Animations are not available for this device');
}

// Runners take an array of animations and play them one after another.
// Fire-and-forget – the call returns immediately, the animation continues in the background
runner.runAndForget([animation]);

// Or wait until the animations finish (replacing the one started above)
await runner.runNew([animation, complexAnimation]);
