import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const api = {
  target: `http://127.0.0.1:${process.env.API_PORT || 8000}`,
  rewrite: path => path.replace(/^\/api/, ''),
};

// The preview of the built site applies the same content policy as production: the browser tests run under it.
const caddyfile = new URL('../deploy/Caddyfile', import.meta.url);
const policy = existsSync(caddyfile) && /Content-Security-Policy "([^"]+)"/.exec(readFileSync(caddyfile, 'utf8'))?.[1];

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: {
    proxy: { '/api': api },
    // The project journal at the repository root is shown inside the interface.
    fs: { allow: ['..'] },
  },
  preview: {
    proxy: { '/api': api },
    headers: policy ? { 'Content-Security-Policy': policy } : {},
  },
  test: {
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost/' } },
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
