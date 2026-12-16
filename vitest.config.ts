import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

// WxtVitest wires up WXT auto-imports, path aliases and an in-memory
// `browser` API (fake-browser) so extension code can be unit tested in Node.
export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    include: ['**/*.test.ts', '**/*.test.tsx'],
    exclude: ['**/node_modules/**', '.output', '.wxt', 'server/**'],
  },
});
