#!/usr/bin/env node
// Packed-consumer smoke check.
//
// Packs the SDK exactly as it would be published, installs the tarball into a fresh
// project outside of this repository's dependency tree and then:
//   1. loads the public entry point through both `require()` and `import`,
//   2. parses CSS colors and runs a finite animation on a fake (hardware-free) BlinkStick,
//   3. type-checks a consumer project against the published declarations
//      (strict, skipLibCheck: false, types: ["node"]).
//
// The runtime part runs on the Node binary executing this script, so CI runs it on the exact
// lowest supported releases.
//
// Usage: node scripts/smoke-packed-consumer.mjs [--omit-optional] [--keep]
//   --omit-optional  install with `--omit=optional` (node-hid only, no libusb backend)
//   --keep           keep the temporary directory for inspection

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const omitOptional = process.argv.includes('--omit-optional');
const keep = process.argv.includes('--keep');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const rootPackage = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));

function run(cmd, args, cwd) {
  console.log(`$ ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}

function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'blinkstick-smoke-'));
  try {
    // `prepack` rebuilds dist/, so the tarball always reflects the current sources.
    run(npm, ['pack', '--pack-destination', workDir], repoRoot);
    const packageName = rootPackage.name.replace(/^@/, '').replace('/', '-');
    const tarball = join(workDir, `${packageName}-${rootPackage.version}.tgz`);

    const consumer = join(workDir, 'consumer');
    mkdirSync(consumer);
    writeFileSync(
      join(consumer, 'package.json'),
      JSON.stringify({ name: 'blinkstick-smoke-consumer', private: true, version: '0.0.0' }),
    );
    run(
      npm,
      [
        'install',
        '--no-audit',
        '--no-fund',
        '--no-package-lock',
        // A local tarball counts as a non-registry source, so npm would run the SDK's own
        // `prepare` (husky) script, which never runs for registry installs. node-hid and usb
        // ship prebuilt binaries, so skipping install scripts matches a registry install.
        '--ignore-scripts',
        ...(omitOptional ? ['--omit=optional'] : []),
        tarball,
        `typescript@${rootPackage.devDependencies.typescript}`,
        `@types/node@${rootPackage.devDependencies['@types/node']}`,
      ],
      consumer,
    );

    writeFileSync(join(consumer, 'runtime-check.cjs'), RUNTIME_CHECK);
    writeFileSync(
      join(consumer, 'runtime-check.mjs'),
      `import { createRequire } from 'node:module';\n` +
        `import * as sdk from '@ginden/blinkstick-v2';\n` +
        `const check = createRequire(import.meta.url)('./runtime-check.cjs');\n` +
        `await check(sdk, 'import');\n`,
    );
    writeFileSync(
      join(consumer, 'runtime-require.cjs'),
      `require('./runtime-check.cjs')(require('@ginden/blinkstick-v2'), 'require').catch((e) => {\n` +
        `  console.error(e);\n  process.exitCode = 1;\n});\n`,
    );
    run(process.execPath, ['runtime-require.cjs'], consumer);
    run(process.execPath, ['runtime-check.mjs'], consumer);

    writeFileSync(join(consumer, 'tsconfig.json'), JSON.stringify(TSCONFIG, null, 2));
    writeFileSync(join(consumer, 'consumer.ts'), TYPES_CHECK);
    run(process.execPath, [join(consumer, 'node_modules/typescript/bin/tsc'), '-p', '.'], consumer);

    console.log(
      `Packed-consumer smoke check passed on Node ${process.version}` +
        (omitOptional ? ' (optional dependencies omitted)' : ''),
    );
  } finally {
    if (keep) {
      console.log(`Kept ${workDir}`);
    } else {
      rmSync(workDir, { recursive: true, force: true });
    }
  }
}

// --- Fixtures written into the consumer project -------------------------------------------

const TSCONFIG = {
  compilerOptions: {
    target: 'ES2022',
    module: 'node16',
    moduleResolution: 'node16',
    strict: true,
    skipLibCheck: false,
    noEmit: true,
    types: ['node'],
  },
  files: ['consumer.ts'],
};

const TYPES_CHECK = `
import { findFirstAsync, SimpleFrame, type BlinkStick } from '@ginden/blinkstick-v2';

const frame: SimpleFrame = SimpleFrame.colorAndDuration('red', 50);
const duration: number = frame.duration;

async function main(): Promise<BlinkStick | null> {
  return await findFirstAsync();
}

// Public arguments keep useful checking: these must stay compile errors.
// @ts-expect-error duration must be a number
SimpleFrame.colorAndDuration('red', '50');
// @ts-expect-error a bare number is not a color
SimpleFrame.colorAndDuration(42, 50);

export { main, duration };
`;

const RUNTIME_CHECK = `
'use strict';
const assert = require('node:assert/strict');

/** Transport that records feature reports instead of talking to USB. */
function createFakeTransport(UsbTransport) {
  return class FakeTransport extends UsbTransport {
    reports = [];
    async sendFeatureReport(data) {
      this.reports.push([...data]);
      return data.length;
    }
    async getFeatureReport(reportId, reportLength) {
      return Buffer.alloc(reportLength);
    }
    getDeviceInfo() {
      return {
        product: 'BlinkStick Nano',
        manufacturer: 'Agile Innovative Ltd',
        serialNumber: 'BS000001-3.0',
        vendorId: 0x20a0,
        productId: 0x41e5,
        release: 0x202,
      };
    }
    async close() {}
  };
}

module.exports = async function check(sdk, how) {
  const { BlinkStick, UsbTransport, SimpleFrame, colorInputToRgbTuple } = sdk;
  assert.equal(typeof sdk.findFirstAsync, 'function', how + ': findFirstAsync is exported');

  class FakeStick extends BlinkStick {
    isSync = false;
    constructor(transport) {
      super(transport);
    }
  }
  const transport = new (createFakeTransport(UsbTransport))();
  const stick = new FakeStick(transport);

  // Color parsing: keyword table and the CSS parser (color-rgba) path.
  assert.deepEqual(colorInputToRgbTuple('orange'), [255, 165, 0]);
  await stick.setColor('hsl(120, 100%, 50%)');
  assert.deepEqual(transport.reports.at(-1).slice(-3), [0, 255, 0], how + ': CSS color reached device');

  // A finite animation through the runner (uses AbortSignal.any).
  transport.reports.length = 0;
  await stick.animation.run([
    [SimpleFrame.colorAndDuration('red', 20), SimpleFrame.colorAndDuration('blue', 20)],
  ]);
  assert.equal(transport.reports.length, 2, how + ': one report per frame');
  // Nano has 2 LEDs, data is GRB.
  assert.deepEqual(transport.reports.at(-1).slice(2, 8), [0, 0, 255, 0, 0, 255]);

  await stick.close();
  console.log(how + ': OK');
};
`;

main();
