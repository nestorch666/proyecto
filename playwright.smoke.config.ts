import { defineConfig } from "@playwright/test";

const PORT = 4175;
const deployed = process.env.SMOKE_URL?.replace(/\/$/, "");
// Clave pública de la demo de Supabase local (la misma para todo el mundo).
const LOCAL_ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";

/**
 * Pruebas de humo (`npm run test:smoke`), en un celular 390×844.
 * - Con `SMOKE_URL`: revisan esa URL desplegada (solo lectura, no crean datos).
 * - Sin `SMOKE_URL`: construyen la app en modo Supabase y la prueban contra Supabase local.
 */
export default defineConfig({
  testDir: "tests/smoke",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: deployed ?? `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "es",
    trace: "off",
  },
  webServer: deployed
    ? undefined
    : {
        command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
        url: `http://localhost:${PORT}`,
        env: {
          VITE_DATA_SOURCE: "supabase",
          VITE_SUPABASE_URL:
            process.env.SMOKE_SUPABASE_URL ?? "http://127.0.0.1:54321",
          VITE_SUPABASE_ANON_KEY:
            process.env.SMOKE_SUPABASE_ANON_KEY ?? LOCAL_ANON,
        },
        reuseExistingServer: false,
        timeout: 180_000,
      },
});
