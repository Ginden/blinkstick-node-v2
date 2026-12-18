Extremely simple example how to set up HyperHDR with this library. Should work with Hyperion too.

Every BlinkStick device on your system is registered.

Requires Node v22.6 or higher.

```bash
npm ci && npm start
```

## Listening address and ports

Each device gets its own UDP listener bound to the **loopback interface only** (`127.0.0.1`), so HyperHDR has to run on the same machine. Every datagram received on a port is written straight to the LEDs, which is why the listener is not exposed on other interfaces. If you really need remote access, change `HOST` in [`index.mts`](./index.mts) and restrict the port with a firewall.

Ports are assigned in discovery order: the first device listens on `19444`, the second on `19445`, and so on. On startup the example prints the actual bound address and port for every device, together with its persistent ID, e.g.:

```
Device #0 (ID 3f2a..., 8 LEDs) is listening on udp://127.0.0.1:19444
```

In HyperHDR, add a "UDP raw" LED device per BlinkStick with target `127.0.0.1` and the port printed for it.

## Datagram format and write policy

- 3 bytes: one RGB color applied to all LEDs.
- 3×n bytes: one color per LED, passed to `setColors` as-is.
- Anything else is logged as malformed and ignored.

Writes to a device are serialized: at most one write is in flight per device, and while it runs only the **newest** frame is kept (older pending frames are dropped). The LEDs therefore catch up with the live picture instead of replaying a backlog, and a slow device does not hold up other devices.

If a write fails (for example the device was unplugged), the error is logged with the device ID, that frame is dropped, and the listener keeps running: the next received frame is written normally.

## Tests

The listener logic lives in [`listener.mts`](./listener.mts) and is tested with a fake device (no HyperHDR or BlinkStick needed). Run `npm test` from the repository root.
