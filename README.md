# BlinkStick v2 – modern TypeScript SDK for BlinkStick LEDs

> Control your BlinkStick devices from Node.js with a **TypeScript-first, Promise-powered** API and a powerful animation engine.

## Why choose this fork?

- **Modern development stack** – written in TypeScript, ships with type definitions, uses modern JS features
- **Promises & `async`/`await` everywhere** – no legacy callbacks.
- **Rich animation toolkit** – create complex, FPS-safe animations with `Animation`, `AnimationBuilder` and helpers.
- **Color parsing super-powers** – English color names, CSS strings (`#ff0000`, `rgb(255,0,0)`), tuples… even `random`.
- **Support for async `node-hid` APIs** - you can control devices without blocking the event loop.
- **Works with the official BlinkStick devices**
- **Node 20.19+ / 22.12+ ready** – leverages the latest language and runtime features.

---

### Quick install

```bash
npm i @ginden/blinkstick-v2
```

### Quick example

<!-- example: examples/readme/quick-start.ts -->

```ts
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
```

👉 **Need more?** Browse the full, searchable API reference at <https://ginden.github.io/blinkstick-node-v2>.

---

<!-- TOC start (generated with https://github.com/derlin/bitdowntoc) -->

- [About this project](#about-this-project)
- [Changes from the original library in v2](#changes-from-the-original-library-in-v2)
- [Big changes in v3](#big-changes-in-v3)
  - [BlinkStick Flex on Linux](#blinkstick-flex-on-linux)
  - [Known issues](#known-issues)
- [Devices](#devices)
- [Requirements](#requirements)
- [Install BlinkStick node module](#install-blinkstick-node-module)
- [Getting started](#getting-started)
  - [Async (recommended)](#async-recommended)
    - [Easy mistakes](#easy-mistakes)
  - [Sync API](#sync-api)
    - [Usage examples](#usage-examples)
- [Animation API](#animation-api)
  - [Generators](#generators)
  - [Limitations](#limitations)
  - [Known issues](#known-issues-1)
- [Missing information / help wanted 🕵️‍♀️](#missing-information--help-wanted-)
- [Permission problems](#permission-problems)
- [Contributing](#contributing)
- [Testing](#testing)
  - [Manual test](#manual-test)
  - [Automated tests](#automated-tests)
  - [REPL](#repl)
  - [Debug device commands](#debug-device-commands)
  - [Coverage](#coverage)
- [Maintainer](#maintainer)
  - [Original maintainers](#original-maintainers)
- [Copyright and License](#copyright-and-license)

<!-- TOC end -->

### Jump to REPL

```bash
git clone git@github.com:Ginden/blinkstick-node-v2.git
cd blinkstick-node-v2
npm ci
npm run repl
```

This will automatically find all your BlinkStick devices and assign them to global variables. Just type:

```js
blinkStickNano.leds().setColor('red');
```

## About this project

This project is a **fork** of the original [blinkstick-node](https://github.com/arvydas/blinkstick-node) library.  
It aims to keep the spirit and feature-set of the original while bringing the code base into the modern TypeScript & Promise world.

BlinkStick Node provides an interface to control BlinkStick devices connected to your computer with Node.js.

What is BlinkStick? It's a tiny USB-controlled RGB LED device. Learn more at <https://www.blinkstick.com>.

## Changes from the original library in v2

- TypeScript
- All methods taking callbacks now return Promises
- Most animation methods allow `AbortSignal` (this is only partially supported, your mileage may vary)
- ~~Many methods return results of setting a feature report on device instead of `undefined`~~ (this one was reverted in v3, as it caused crashes)
- Requires Node.js 20.0 or higher

## Big changes in v3

- Added support for arbitrary animations
  - This is usable through `blinkstick.animation` namespace
  - `Animation` bag class for common animations
  - Exposed lots of lower-level animation methods
  - Exposed `AnimationBuilder` class for building animations
- Removed lots of low-level or unnecessary methods
- Added subclasses `BlinkStickSync` and `BlinkStickAsync` for sync and async APIs and future specialization
  - Future specializations will likely be `BlinkStickProSync` and `BlinkStickProAsync`, as the Pro device seems to have lots of unusual features

**BREAKING CHANGES**:

- Restored original return types of several methods
- No `string` when dealing with low-level data - use `Buffer` instead, we assume that you know what you are doing

### Manual testing

To see what a library can do, clone git repository and run:

```bash
npm run test:manual
```

### BlinkStick Flex on Linux

Read [notes on hardware and firmware](./notes-on-hardware.md).

### Known issues

- `BlinkStick Square` devices identify themselves as just `BlinkStick`. If you try to find base BlinkStick device using `findFirst("BlinkStick")`, it may find a `BlinkStick Square` instead. This is unlikely to affect users with only one BlinkStick device connected, but if you have both `BlinkStick` and `BlinkStick Square`, you may need to do some workarounds to distinguish them. Look at [consts/device-descriptions.ts](src/consts/device-descriptions.ts) for detection logic.
- `BlinkStick Flex` won't work on Linux due to [kernel limitations](./notes-on-hardware.md).

## Devices

If you want to gift or buy me a BlinkStick device for testing purposes, please email me.

**Tested**:

- BlinkStick Nano
- BlinkStick Square

**Should work**:

- BlinkStick
- BlinkStick Strip
- BlinkStick Strip Mini
- BlinkStick Flex on MacOS and Windows

**Does not work**:

- BlinkStick Flex on Linux

**Variable LED count**

_BlinkStick Flex_ and _BlinkStick Pro_ come with a variable number of LEDs.

Library by default assumes that you have maximal number of LEDs available.

If not, you can set the number of LEDs using `ledCount` property on `BlinkStick` instance (this only changes the
library's view of the device):

<!-- example: examples/readme/led-count.ts -->

```ts
blinkstick.ledCount = 42;
```

or write it permanently to the device using `setLedCountAtDevice` method (integer in range 1..255; local `ledCount` is
updated only if the write succeeds), or read it from the device with `loadLedCountFromDevice()`:

<!-- example: examples/readme/led-count.ts -->

```ts
await blinkstick.setLedCountAtDevice(42);
await blinkstick.loadLedCountFromDevice();
```

The value must be a non-negative integer (`0` means "unknown"). Changing it stops a running animation; an
`AnimationRunner` (`blinkstick.animation`) or `LedGroup` (`blinkstick.leds()`) obtained earlier stays valid and uses the
new LED count on its next write.

## Requirements

- Node.js 20.19 or newer on the 20.x line, or 22.12 or newer. Earlier releases cannot `require()` the ES-module-only color parser (`color-rgba`) from this CommonJS package, and Node 20.0–20.2 also lack `AbortSignal.any()` used by animations.

## Install BlinkStick node module

Install using npm:

```shell
npm install @ginden/blinkstick-v2
```

The libusb backend (`usb` package) is an optional dependency. If you only use the default `node-hid` backend, you can skip it:

```shell
npm install @ginden/blinkstick-v2 --omit=optional
```

Type declarations are self-contained: TypeScript consumers need only `@types/node`, with or without the `usb` package installed.

## Getting started

### Async (recommended)

Using async APIs is the recommended way. While even sync APIs use Promises, they may block the event loop, which is not a
good practice.

Read docs of [`node-hid`](https://github.com/node-hid/node-hid?tab=readme-ov-file#async-vs-sync-api) for more
information.

Note: under the hood the async flavour wraps `node-hid`’s `HIDAsync` class, while the sync API talks to `HID`.  
The async version keeps the Node.js event loop free during USB I/O and is therefore recommended for most real-world applications.

```ts
import { BlinkStick, findFirstAsync } from '@ginden/blinkstick-v2';

const blinkstick = await findFirstAsync();
```

#### Easy mistakes

If you are using Async API, you might accidentally let `Blinkstick` instance to be garbage-collected. This will emit a
warning, because `Blinkstick` instance holds reference to C API object. To avoid it, just call `close` or
use [explicit resource management](https://github.com/tc39/proposal-explicit-resource-management).

Direct construction of `BlinkStick` is not recommended.

### Sync API

```ts
import { BlinkStick, findFirst } from '@ginden/blinkstick-v2';

const blinkstick = findFirst();
```

#### Usage examples

```ts
// Color names are allowed
await blinkstick.pulse('red');
// "random" is also allowed
await blinkstick.pulse('random');
// RGB values are allowed
await blinkstick.pulse(100, 0, 0);
// RGB values as hex string are allowed
await blinkstick.pulse('#ff0000');
// RGB values as hex string are allowed
await blinkstick.pulse('ff0000');
// Well, even rgb(255, 0, 0) is allowed
await blinkstick.pulse('rgb(255, 0, 0)');

await blinkstick.setColor('red');

// Will work only if you have at least 2 LEDs
await blinkstick.led(0).setColor('green');
await blinkstick.led(1).setColor('blue');

// Set color of all LEDs
await blinkstick.leds().setColor('yellow');
```

### libusb

If you want to use `usb` instead of `node-hid`, you can do so by using functions provided within `usb` namespace, like that:

```ts
import { usb } from '@ginden/blinkstick-v2';

const stick = await usb.findFirst();
```

### Custom tansport

See [advanced.md](./advanced.md).

## Animation API

Let's start with an example:

<!-- example: examples/readme/animation.ts -->

```ts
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
```

The imported `complexAnimation` is built with `AnimationBuilder`:

<!-- example: examples/readme/animation-builder.ts -->

```ts
import { AnimationBuilder } from '@ginden/blinkstick-v2';

export const complexAnimation = AnimationBuilder.startWithBlack(50)
  // Add black-red-black pulse over 1 second
  .addPulse('red', 1000)
  // Appends new animation to the end of the current one
  .append(
    AnimationBuilder
      // Starts with white color
      .startWithColor('white', 1000)
      // Pulses to green over 500ms
      .addPulse('green', 500)
      // Pulses to yellow over 500ms
      .addPulse([255, 255, 0], 500)
      // Morphs to red over 500ms
      .morphToColor({ r: 255, g: 0, b: 0 }, 500)
      // Waits with result of previous steps for 1 second
      .wait(1000)
      .build(),
  )
  // Repeats the whole animation 3 times
  .repeat(3)
  // Wait with last frame for 1 second
  .wait(1000)
  // Morphs to purple over 1 second
  .morphToColor('purple', 1000)
  // This is really advanced feature that allows you to transform each frame
  .transformEachFrame((frame) => frame)
  .build();
```

`Animation` bag class is a simple convenience wrapper for several common animations and generates `FrameIterable` objects.

`AnimationBuilder` is a more advanced class that allows you to build complex animations.

What is `FrameIterable`?

```ts
type FrameIterable = Iterable<Frame> | AsyncIterable<Frame>;
```

`SimpleFrame` is a class of `{rgb: RgbTuple, duration: number}`. It's used by animation runner to change color of all LEDs at once.

`ComplexFrame` is a class of `{leds: RgbTuple[], duration: number}`. It's used by animation runner to change color of each LED separately. Number of LEDs must match the number of LEDs in the device.

`WaitFrame` is a class of `{duration: number}`. It's used by animation runner to wait for a given duration.

### Generators

Most of Animation APIs will throw if you pass a generator. This is there to prevent you from shooting yourself in the foot.

Why?

```ts
import { SimpleFrame } from '@ginden/blinkstick-v2';

function* gen() {
  yield SimpleFrame.colorAndDuration('white', 500);
  yield SimpleFrame.colorAndDuration('red', 500);
}

repeat(gen(), 3);

// This would yield only 2 frames - generator doesn't implicitly "fork" when iterated multiple times
```

### Limitations

All built-in methods will throw if you try to generate animation with FPS higher than 100. As `BlinkStick Nano` is de facto limited to 75 FPS, it should be enough.

Your custom animation may be "faster" than that, but expect drift and other issues.

### Known issues

- Dreaded `could not get feature report from device` - this error occurs somewhere in the `node-hid` library and its dependencies,
  and is most likely to occur when calling methods in tight loops. See https://github.com/node-hid/node-hid/issues/561

## Missing information / help wanted 🕵️‍♀️

The project is already usable in production, however some pieces of documentation are still scarce. Feel free to open a PR if you can help with any of the items below:

1. **Device matrix** – a table that documents which features work on every BlinkStick model (Nano, Strip, Flex, Pro…).
2. **LED channel / mode reference** – hands-on explanation of the low-level `setMode`, `setChannel` helpers and how they relate to the hardware.
3. **Standalone CLI**
4. **Animation cookbook** – ready-to-copy recipes such as breathing, rainbow cycles, theatre chase, progress bars, etc.
5. **Troubleshooting on Windows** – the `udev` paragraph covers Linux, but Windows quirks and Zadig drivers need love too.

Your contributions are highly appreciated! 🙏

## Permission problems

If you get an error message on Linux:

    Error: cannot open device with path /dev/hidraw0

your user cannot open the BlinkStick's device node. Grant access only to the account that needs it; avoid `MODE="0666"`, which lets every local account write to the device (including its persistent InfoBlock storage).

Both rules below match the BlinkStick USB ID `20a0:41e5` and cover the two device nodes the library may open:

- `/dev/hidrawN` – used by the default `node-hid` backend,
- `/dev/bus/usb/BBB/DDD` – used by the `libusb` backend (`usb` namespace).

**Desktop user (active local session).** The `uaccess` tag makes systemd-logind add an ACL for the user of the active local session; everyone else gets no access (`MODE="0660"`, owned by `root`):

```shell
sudo tee /etc/udev/rules.d/70-blinkstick.rules <<'EOF'
# node-hid: /dev/hidrawN
KERNEL=="hidraw*", SUBSYSTEM=="hidraw", ATTRS{idVendor}=="20a0", ATTRS{idProduct}=="41e5", MODE="0660", TAG+="uaccess"
# libusb: /dev/bus/usb/BBB/DDD
SUBSYSTEM=="usb", ENV{DEVTYPE}=="usb_device", ATTR{idVendor}=="20a0", ATTR{idProduct}=="41e5", MODE="0660", TAG+="uaccess"
EOF
```

Rule order matters: the `uaccess` tag is only acted upon by systemd's `73-seat-late.rules`, so the file name must sort before `73-` (hence `70-`). The old `85-…` name would be too late.

**Headless service (no login session).** Use a dedicated group instead and add the service account to it:

```shell
sudo groupadd --system blinkstick
sudo usermod -aG blinkstick my-service-user   # or SupplementaryGroups=blinkstick in a systemd unit
sudo tee /etc/udev/rules.d/70-blinkstick.rules <<'EOF'
# node-hid: /dev/hidrawN
KERNEL=="hidraw*", SUBSYSTEM=="hidraw", ATTRS{idVendor}=="20a0", ATTRS{idProduct}=="41e5", GROUP="blinkstick", MODE="0660"
# libusb: /dev/bus/usb/BBB/DDD
SUBSYSTEM=="usb", ENV{DEVTYPE}=="usb_device", ATTR{idVendor}=="20a0", ATTR{idProduct}=="41e5", GROUP="blinkstick", MODE="0660"
EOF
```

Check the rule syntax with `udevadm verify /etc/udev/rules.d/70-blinkstick.rules` (systemd 254+; you can also run it on a copy of the file before installing it — the group variant needs the group to exist). Then reload the rules and re-plug the device (or trigger the events):

    sudo udevadm control --reload-rules && sudo udevadm trigger

Inspect the effective permissions:

```shell
# node-hid: find the hidraw node(s) of the BlinkStick and show owner, mode and ACL
for d in $(grep -l 'HID_ID=0003:000020A0:000041E5' /sys/class/hidraw/*/device/uevent); do
  node=/dev/$(basename "$(dirname "$(dirname "$d")")")
  ls -l "$node" && getfacl -p "$node"
done
# libusb: /dev/bus/usb/<bus>/<device> as reported by lsusb
lsusb -d 20a0:41e5 | while read -r _ bus _ dev _; do
  node=/dev/bus/usb/$bus/${dev%:}
  ls -l "$node" && getfacl -p "$node"
done
```

You should see `crw-rw----` with owner `root`, plus `user:<you>:rw-` in the ACL (desktop variant) or group `blinkstick` (service variant). Other accounts have no access. You may need to log out and back in after `usermod`.

## Contributing

Open pull requests, you are welcome.

## Testing

To run tests, you need to have Blinkstick device connected to your computer. This makes it impossible to run tests on
CI, and even typical automated testing is rather challenging.

### Manual test

Run `npm run test:manual` and follow the instructions. You should physically see the device changing colors, and you
will answer yes/no to the questions.

### Automated tests

As most interesting parts of the library require a Blinkstick device and human eye to operate (both unavailable in GitHub Actions), we have rather limited automated tests, testing mostly utility functions and frame generation.

Just run `npm test` and it will run the tests.

### REPL

You can run `npm run repl` to start a REPL with the library loaded. This is useful for quick experiments and testing.

```bash
npm run repl
```

Then you can run commands like:

```ts
await blinkStickNano.morph('red');
```

### Debug device commands

You can track reads and writes to the device by setting certain environment variables.

Eg.

```
export BLINKSTICK_DEBUG="/tmp/b-%PID.log"
```

The following variables are interpolated:

- `%PID` – process ID of the current process
- `%RELEASE` - release version of the device
- `%SERIAL` - serial number of the device
- `%NAME` - name of the device

Then run your script, and it will log all reads and writes to the device to the specified file.

This file is line-delimited JSON, with each line being a single read or write operation.

### Coverage

A proper coverage report would run both manual and automated tests. Feel free to open a PR if you have an idea how to do it.

## Maintainer

- Michał Wadas - [https://github.com/Ginden](https://github.com/Ginden)

### Original maintainers

- Arvydas Juskevicius - [http://twitter.com/arvydev](http://twitter.com/arvydev)
- Paul Cuthbertson - [http://twitter.com/paulcuth](http://twitter.com/paulcuth)

## Copyright and License

Copyright (c) 2014 Agile Innovative Ltd and contributors
Copyright (c) 2025 Michał Wadas

Released under MIT license.
