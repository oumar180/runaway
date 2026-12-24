import { defineConfig } from '@playwright/test';

// The built site, the real API on a throwaway database, and a stand-in for OpenStreetMap: nothing leaves the machine.
const PYTHON = process.env.PYTHON || 'python';
const API_PORT = 8071;
const SITE_PORT = 4171;
const OSM_PORT = 8072;
const database = `sqlite:////tmp/runaway-e2e-${process.pid}.db`;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${SITE_PORT}`,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
    // A browser already on the machine can be used instead of the one of Playwright.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: [
    { command: 'node e2e/fake-osm.js', port: OSM_PORT, env: { PORT: String(OSM_PORT) } },
    {
      command: `${PYTHON} -m alembic upgrade head && ${PYTHON} -m uvicorn app.main:app --port ${API_PORT}`,
      cwd: '../backend',
      url: `http://127.0.0.1:${API_PORT}/ready`,
      env: {
        DATABASE_URL: database,
        LLM_PROVIDER: 'fake',
        GEOCODER_URL: `http://127.0.0.1:${OSM_PORT}/search`,
        RATE_LIMIT_CREATIONS_PER_IP: '1000',
        RATE_LIMIT_CREATIONS_GLOBAL: '1000',
      },
    },
    {
      command: `npm run build && npx vite preview --host 127.0.0.1 --port ${SITE_PORT} --strictPort`,
      port: SITE_PORT,
      env: { API_PORT: String(API_PORT) },
    },
  ],
});
