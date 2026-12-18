import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // Lets README examples (examples/readme) import the package by its public name.
      '@ginden/blinkstick-v2': fileURLToPath(new URL('./src/index.ts', import.meta.url)),
    },
  },
});
