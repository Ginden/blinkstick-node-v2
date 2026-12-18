import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SimpleFrame, WaitFrame, type Frame } from '../src';
import { complexAnimation } from '../examples/readme/animation-builder';

// README code blocks preceded by `<!-- example: examples/readme/<file> -->` must appear verbatim in
// that file. The files are type-checked against the public entry point by `npm run typecheck:examples`.
const root = join(__dirname, '..');
const exampleDir = join(root, 'examples/readme');

function readmeExamples(): { file: string; code: string }[] {
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  const marker = /<!-- example: (examples\/readme\/[\w.-]+) -->\s*```ts\n([\s\S]*?)```/g;
  return [...readme.matchAll(marker)].map(([, file, code]) => ({ file, code }));
}

describe('README examples', () => {
  it('reference every checked example file', () => {
    const referenced = new Set(readmeExamples().map(({ file }) => file));
    const files = readdirSync(exampleDir).map((f) => `examples/readme/${f}`);

    expect([...referenced].sort()).toEqual(files.sort());
  });

  it.each(readmeExamples())('$file contains the README snippet verbatim', ({ file, code }) => {
    expect(readFileSync(join(root, file), 'utf8')).toContain(code);
  });
});

describe('README AnimationBuilder example', () => {
  async function collect(): Promise<Frame[]> {
    const frames: Frame[] = [];
    for await (const frame of complexAnimation) frames.push(frame);
    return frames;
  }

  it('keeps the inner wait in every repetition and the outer wait', async () => {
    const waits = (await collect()).filter((f) => f instanceof WaitFrame);

    expect(waits.map((w) => w.duration)).toEqual([1000, 1000, 1000, 1000]);
  });

  it('morphs from red to purple after the final wait', async () => {
    const frames = await collect();
    const lastWait = frames.findLastIndex((f) => f instanceof WaitFrame);
    const transition = frames.slice(lastWait + 1);

    expect(transition.length).toBeGreaterThan(1);
    expect(transition.filter((f) => !(f instanceof SimpleFrame))).toEqual([]);
    const [firstStep] = transition as SimpleFrame[];
    expect(firstStep.rgb[0]).toBeLessThan(255);
    expect(firstStep.rgb[0]).toBeGreaterThan(128);
    expect((transition.at(-1) as SimpleFrame).rgb).toEqual([128, 0, 128]);
  });
});
