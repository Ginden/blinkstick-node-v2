import { describe, expect, it } from 'vitest';
import * as path from 'node:path';
import ts from 'typescript';
import {
  createRecordingLegacyStick,
  createRecordingStrip,
} from './helpers/single-led-recording-transport';

describe('Led wrapper addressing', () => {
  it('led(1).setColor("blue") writes blue to index 1', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.led(1).setColor('blue');
    expect(transport.sent).toEqual([[5, 0, 1, 0, 0, 255]]);
  });

  it('numeric led(1).setColor addresses the same LED', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.led(1).setColor(0, 0, 255);
    expect(transport.sent).toEqual([[5, 0, 1, 0, 0, 255]]);
  });

  it('led(1).turnOff addresses LED 1', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.led(1).turnOff();
    expect(transport.sent).toEqual([[5, 0, 1, 0, 0, 0]]);
  });

  it('documented named-color call type-checks while unknown names are rejected', () => {
    const source = `
      import { Led } from './src/led/led';
      declare const led: Led;
      void led.setColor('blue');
      void led.setColor(0, 0, 255);
      void led.setColor([0, 0, 255]);
      // @ts-expect-error not a known color keyword
      void led.setColor('definitely-not-a-color');
    `;
    const root = path.resolve(__dirname, '..');
    const fileName = path.join(root, '__led-typecheck__.ts');
    const options: ts.CompilerOptions = {
      strict: true,
      noEmit: true,
      target: ts.ScriptTarget.ES2021,
      module: ts.ModuleKind.CommonJS,
      moduleResolution: ts.ModuleResolutionKind.Node10,
      esModuleInterop: true,
      skipLibCheck: true,
      types: ['node'],
    };
    const host = ts.createCompilerHost(options);
    const originalGetSourceFile = host.getSourceFile.bind(host);
    host.getSourceFile = (name, languageVersion, ...rest) =>
      name === fileName
        ? ts.createSourceFile(name, source, languageVersion)
        : originalGetSourceFile(name, languageVersion, ...rest);
    const program = ts.createProgram([fileName], options, host);
    const diagnostics = ts
      .getPreEmitDiagnostics(program)
      .filter((d) => d.file?.fileName === fileName)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    expect(diagnostics).toEqual([]);
  }, 30_000);
});

describe('setColor report selection', () => {
  it.each([
    ['omitted address', [1, 2, 3] as const],
    ['explicit zero channel and index', [1, 2, 3, { channel: 0, index: 0 }] as const],
    ['zero index only', [1, 2, 3, { index: 0 }] as const],
  ])('%s uses the first-pixel report', async (_name, args) => {
    const { stick, transport } = createRecordingStrip();
    await stick.setColor(...(args as Parameters<typeof stick.setColor>));
    expect(transport.sent).toEqual([[1, 1, 2, 3]]);
  });

  it('named colors at the default address use the first-pixel report', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.setColor('red');
    expect(transport.sent).toEqual([[1, 255, 0, 0]]);
  });

  it('nonzero index uses the addressed report', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.setColor(1, 2, 3, { index: 4 });
    expect(transport.sent).toEqual([[5, 0, 4, 1, 2, 3]]);
  });

  it('nonzero channel uses the addressed report', async () => {
    const { stick, transport } = createRecordingStrip();
    await stick.setColor('#010203', { channel: 2 });
    expect(transport.sent).toEqual([[5, 2, 0, 1, 2, 3]]);
  });
});

describe('software color patch workaround', () => {
  it('keeps the requested address on both writes when it emits two', async () => {
    const { stick, transport } = createRecordingLegacyStick();
    expect(stick.requiresSoftwareColorPatch).toBe(true);
    // Current device color is (20, 10, 30); requesting (10, 20, 30) triggers the R/G swap workaround.
    transport.setFirstPixel([20, 10, 30]);
    await stick.setColor(10, 20, 30, { channel: 1 });
    expect(transport.sent).toEqual([
      [5, 1, 0, 19, 10, 30],
      [5, 1, 0, 10, 20, 30],
    ]);
  });
});
