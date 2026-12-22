import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __ENGINES__: JSON.stringify({ webIfc: 'test', pdfjs: 'test' }), __APP_VERSION__: '"test"', __APP_REVISION__: '"test"' },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', testTimeout: 30_000, hookTimeout: 30_000 },
});
