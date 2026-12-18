## Advanced concepts and recipes

### Custom transports

Core `BlinkStick` class takes instance of [`UsbTransport`](src/transport/usb-transport.ts) as constructor argument.

This is a very thin-layered abstraction over USB communication, so you can obviously implement your own transport layer.

For example, you can implement a transport layer that uses MQTT to communicate with a BlinkStick on RPi or write a transport using [`WebHID`](https://developer.mozilla.org/en-US/docs/Web/API/HIDDevice)

Running this library unchanged on web browser won't work, as `node-hid` is not available in browser environment.

### `.schedule()` method

`.schedule()` is a convenience method that allows you to perform initialization of sync API device without dealing with asynchronous code at the top level.

These methods will be executed in the order they are called before the next color read or write (`setColor`,
`getColor`, `setColors`, `getColors` and everything built on top of them, such as LED groups and animations).

- Scheduled operations run one at a time, each exactly once, even if several color calls start concurrently: all of
  them wait for the same initialization and issue their I/O only after every queued operation has finished.
- Operations scheduled from inside an operation run as part of the same initialization.
- If an operation throws or rejects, every color call waiting for the initialization rejects with that error, without
  sending anything to the device. The failed operation is discarded (not retried); operations queued after it stay
  queued and run before the next color call.

Only a limited set of methods is exposed in a type system to avoid infinite loops and other issues. Color I/O issued
from inside a scheduled operation does not wait for the initialization it is part of.

Example:

```typescript
import { findFirst } from '@ginden/blinkstick-v2';

findFirst()
  .schedule((b) => b.setMode(2))
  .schedule((b) => b.loadLedCountFromDevice());
```

### Persistent device IDs

`blinkstick.id` stores a 16-byte identifier in InfoBlock2 (so InfoBlock2 can't hold other data at the same time).
Layout of the 33-byte report: report ID `0x03`, marker `BLINK_ID` (bytes 1–8), ID (bytes 9–24), zero padding.
`id.getId()` and `blinkstick.byId()` only read; `id.getOrCreateId()` writes once, when no ID is found.

Versions up to 3.4.2 wrote the ID one byte early, over the final `D` of the marker, so `getId()` usually returned
`null` and every `getOrCreateId()` call assigned a fresh ID. Such blocks are still read, without rewriting them:

- If the ID did not start with `44`, the block reads `BLINK_I` + a byte other than `D` + zero padding, which the current
  layout never produces. `getId()` returns the ID printed when it was assigned.
- If the ID started with `44`, the block is indistinguishable from a current one. `getId()` returns the same value
  older versions' `getId()` returned for it (the stored bytes shifted by one, ending in `00`), not the one printed on assignment.

No automatic migration is performed. To make an ID explicit, rewrite it with
`await blinkstick.id.setId(Buffer.from(id, 'hex'))` using the value you rely on.

### Animation runner lifecycle

`blinkstick.animation` owns at most one running animation at a time.

- `run()` rejects if another animation is running; `runNew()` and `runAndForget()` replace it.
- A run **resolves** when all frames were played, and also when it is stopped (`animation.stop()`, `blinkstick.stop()`,
  `blinkstick.close()`, changing `ledCount`) or replaced - regardless of whether it was writing a frame, waiting for the
  frame's duration or waiting for the next frame from your iterable.
- A run **rejects** with `signal.reason` when the `signal` you passed is aborted, and with the original error when a
  device write or your frame source fails.
- `runAndForget()` calls its callback exactly once when the run settles: `null` for the resolved cases above, the error
  otherwise.
- Invalid input (e.g. an empty list of animations) rejects without stopping the animation that is currently running.
- A frame write already in progress is never interrupted. `animation.stop()`, `blinkstick.stop()` and
  `blinkstick.close()` resolve only after it settled (the device is closed afterwards), and a replacement animation starts
  writing only after it settled. A stopped or replaced run never writes another frame.
