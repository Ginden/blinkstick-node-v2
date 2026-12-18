## Advanced concepts and recipes

### Custom transports

Core `BlinkStick` class takes instance of [`UsbTransport`](src/transport/usb-transport.ts) as constructor argument.

This is a very thin-layered abstraction over USB communication, so you can obviously implement your own transport layer.

For example, you can implement a transport layer that uses MQTT to communicate with a BlinkStick on RPi or write a transport using [`WebHID`](https://developer.mozilla.org/en-US/docs/Web/API/HIDDevice)

Running this library unchanged on web browser won't work, as `node-hid` is not available in browser environment.

### `.schedule()` method

`.schedule()` is a convenience method that allows you to perform initialization of sync API device without dealing with asynchronous code at the top level.

These methods will be executed in the order they are called before the next color set or other operation is performed.

Only a limited set of methods is exposed in a type system to avoid infinite loops and other issues.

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
