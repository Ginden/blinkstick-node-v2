# General

## Firmware

- You can find some firmware on [GitHub](https://github.com/arvydas/blinkstick-firmware)
- Code for newer devices is partially available on [other branches](https://github.com/arvydas/blinkstick-firmware/branches/all)
- But this firmware is not complete - it doesn't include certain known feature reports
- Feature reports were partially documented by [subzey](https://github.com/subzey/blinkstick-webhid)
- You can read my code partially documenting them in [feature-reports](src/types/enums/feature-report.ts)
- There is undocumented feature report `0x81` which stores LED count.
  - Writing to it fails with error on my devices, but reading returns updated value after an unplugging device, implying that value is saved to RAM upon boot, and feature report updates only non-volatile memory

## Linux compatibility

- BlinkStick Flex, and likely BlinkStick Pro, devices are **NOT** fully compatible with Linux
- Why?
  - Hidraw driver in Linux kernel doesn't allow sending feature reports bigger than `64` bytes
  - Windows and MacOS use larger buffers, up to `512` bytes
  - BlinkStick Flex expects to receive buffer of `1+16*3=49` bytes for setting first 16 LEDs, but next step is `1+32*3 = 97` bytes - way above 64 bytes
  - Workaround to send multiple feature reports for LEDs beyond 16 results in USB driver errors (this occurs both on `libusb` and `hidapi` wrappers) after LED 22 (some users report failure above LED 20)
- What the SDK does on Linux (`setColors`):
  - The report is chosen from the encoded report length, not the input length: whenever the bulk report would exceed 64 bytes (anything above 16 LEDs), the SDK sends the 16-pixel report for LEDs 0–15 and then one single-pixel report (`0x05`) per LED 16+, on the requested channel.
  - Errors for single-pixel writes up to index 22 are rethrown after retries.
  - Errors for indexes above 22 are swallowed after retries (best effort), because of the firmware limit observed above. This is a hardware observation on my Flex, not something derived from the report format.
- Based on reading Python code, it seems that BlinkStick Pro has similiar issue
  - BlinkStick Pro has up to 192 LEDs, so it would require sending feature reports of `1+192*3=577` bytes, exceeding even Windows/MacOS limits
  - Data is sent per-channel (R/G/B) - so it would require 3 feature reports of `1+64*3=193` bytes each, which is still above 64 bytes limit

## Per-channel capacity (BlinkStick Pro)

- Established from the feature-report format (no hardware needed):
  - The largest bulk report (`0x09`, `Set64Pixels`) is a channel byte followed by `64` GRB triplets, so one bulk write carries at most `64` LEDs for one channel.
  - `setColors()` rejects anything above `64` LEDs with a `RangeError` before sending any report (on every platform). It used to silently truncate to the first `64` LEDs.
- NOT established (no report captures, I don't own a BlinkStick Pro):
  - That Pro's advertised `192` LEDs map to channels `0`, `1` and `2` with `64` LEDs each, and how the outputs are wired in supported Pro setups.
  - Because of that, `leds().setColor()`, `leds().turnOff()` and `turnOffAll()` on a device with `ledCount > 64` (including Pro's default `192`) reject with a `RangeError` before writing, instead of guessing a multi-channel layout. Set `ledCount` to `64` or fewer (or use `setColors(channel, data)` per channel yourself) to drive a Pro.

## Hardware

Currently, I own BlinkStick Nano, BlinkStick Flex and BlinkStick Square devices.

- BlinkStick Nano
  - Highly recommended
- BlinkStick Flex
  - Not recommended for Linux users
- BlinkStick Square
  - I recommend custom diffuser, as default one creates a light-cube effect - negating the benefits of having individually addressable LEDs.
