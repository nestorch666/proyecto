import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Producción: la versión nueva se ofrece con un aviso (`UpdatePrompt`) para no
      // recargar la app en medio de una cotización.
      registerType: "prompt",
      includeAssets: ["icons/icon.svg", "icons/apple-touch-icon.png"],
      manifest: {
        name: "CRM Tienda",
        short_name: "CRM Tienda",
        description:
          "Catálogo, clientes, pedidos y cotizaciones por WhatsApp para tu tienda de ropa.",
        lang: "es",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        theme_color: "#be185d",
        background_color: "#ffffff",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // Precache del build (JS, CSS, HTML, íconos y fotos de demo). Los datos
        // viven en localStorage, no se cachean aquí.
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest}"],
        navigateFallback: "/index.html",
      },
    }),
  ],
  build: {
    // Tras dividir por ruta, el núcleo (React, router, query, zod) queda ~510 kB
    // (157 kB gzip); Lighthouse móvil da 98 en rendimiento, así que se asume.
    chunkSizeWarningLimit: 600,
  },
  test: { include: ["src/**/*.test.ts", "tests/parity/**/*.test.ts"] },
});
