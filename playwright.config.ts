import { defineConfig } from "@playwright/test";

const PORT = 4174;

/** Smoke tests en un celular (390×844, táctil) contra el build con datos de demo. */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "es",
    trace: "off",
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    env: { VITE_DATA_SOURCE: "mock" },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
