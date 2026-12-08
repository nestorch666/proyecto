# CRM Tienda

CRM mobile-first para tiendas de ropa que venden por WhatsApp/Instagram: catálogo con variantes (talla × color), clientes, embudo de pedidos y apartados, cotizador con mensaje de WhatsApp y panel del día.

Etapa 1 (demo): todo funciona con datos de prueba en el navegador (`VITE_DATA_SOURCE=mock`, se guardan en `localStorage`). Más detalles en `CLAUDE.md` y `PLAN.md`.

## Desarrollo

```bash
npm install
npm run dev
```

Comprobaciones: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` `npm run test:e2e` (Playwright, viewport móvil) y `npm run test:smoke` (pruebas de humo de una URL desplegada, ver `docs/operacion.md`).

## Demo instalable (PWA)

El build genera el manifest y el service worker (precache de assets: la app abre sin red tras la primera visita). El ícono provisional está en `public/icons/`; para usar un logo real, reemplaza `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (con margen de seguridad), `apple-touch-icon.png` (180×180) e `icon.svg`.

## Deploy en Vercel

1. En vercel.com: **Add New → Project** e importa este repositorio.
2. Framework: **Vite** (el resto lo toma de `vercel.json`: `npm run build`, salida `dist`, rewrite SPA, cabeceras de caché y de seguridad). Sin variables, la app arranca en modo demo (`mock`); para producción con Supabase, variables por entorno y operación, ver `docs/operacion.md`.
3. Cada push a la rama de producción vuelve a desplegar. En el celular, abre la URL y usa "Añadir a pantalla de inicio".
