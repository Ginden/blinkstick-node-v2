import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // Lets README examples (examples/readme) import the package by its public name.
      '@ginden/blinkstick-v2': fileURLToPath(new URL('./src/index.ts', import.meta.url)),
    },
  },
  test: {
    // Agent/git worktrees live under .claude/ and contain their own copies of the test suite.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
});
