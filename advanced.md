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
