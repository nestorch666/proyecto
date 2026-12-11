# PLAN.md — Roadmap

Regla: una tarea por sesión. Al terminar: checks verdes (`typecheck`, `lint`, `test`, `build`), criterio "Listo" cumplido, marcar `[x]` y commit.
Prueba manual siempre en viewport móvil 390×844 (DevTools).

---

## ETAPA 1 — Demo interactiva (datos en memoria)

### Fase 0 · Base del proyecto

- [x] **0.1 Scaffold del proyecto**
  - Objetivo: proyecto Vite + React + TS strict + Tailwind v4 + Biome + Vitest funcionando. Eliminar la página de prueba (`index.html`/`style.css` antiguos).
  - Archivos: `package.json`, `vite.config.ts`, `tsconfig*.json`, `biome.json`, `index.html`, `src/main.tsx`, `src/index.css`, `.env.example`, `.gitignore`, `vercel.json` (rewrite SPA).
  - Listo: `npm run dev` muestra "CRM Tienda" con estilos Tailwind; los 4 scripts de verificación pasan; existe 1 test trivial que pasa.

- [x] **0.2 Shell de la app y navegación**
  - Objetivo: `AppShell` con header y bottom nav fija (Inicio, Catálogo, ＋Cotizar central destacado, Pedidos, Clientes), rutas vacías con título y React Query provider.
  - Archivos: `src/app/router.tsx`, `src/app/providers.tsx`, `src/app/AppShell.tsx`, `src/features/*/pages/*Page.tsx` (placeholders).
  - Listo: se navega entre las 5 secciones en 390 px; el ítem activo se resalta; el contenido no queda tapado por la barra (safe-area incluida); recargar en `/pedidos` no da 404 en `preview`.

- [x] **0.3 Kit de componentes UI**
  - Objetivo: componentes base reutilizables y accesibles.
  - Archivos: `src/components/ui/` → `Button`, `IconButton`, `Input`, `SearchInput`, `BottomSheet`, `Chip`, `Badge`, `Money`, `EmptyState`, `Skeleton`, `Toast` (+ `useToast`), `Stepper` (− n +).
  - Listo: página oculta `/dev/ui` muestra todos los componentes; BottomSheet abre/cierra con gesto/botón y bloquea el scroll de fondo; tap targets ≥ 44 px.

### Fase 1 · Dominio y datos de prueba

- [x] **1.1 Modelo de dominio y utilidades puras**
  - Objetivo: esquemas zod y tipos; dinero en centavos; teléfonos; etiquetas en español.
  - Archivos: `src/domain/schemas.ts`, `src/domain/money.ts`, `src/domain/labels.ts`, `src/lib/phone.ts`, `src/lib/format.ts`, tests `*.test.ts`.
  - Listo: tests cubren `formatMoney`, suma/porcentaje en centavos sin errores de redondeo, `normalizePhone` (con/sin código de país, espacios, guiones).

- [x] **1.2 Reglas de negocio: precios y estados**
  - Objetivo: `pricing.ts` (subtotal, precio mayorista, delivery, descuento, total, saldo) y `orderStatus.ts` (transiciones permitidas + cálculo de efecto en stock).
  - Archivos: `src/domain/pricing.ts`, `src/domain/orderStatus.ts` + tests.
  - Listo: tests de todas las transiciones válidas/ inválidas del §6 de CLAUDE.md; apartar sin stock suficiente devuelve error tipado; cancelar un apartado devuelve el stock.

- [x] **1.3 Datos semilla realistas**
  - Objetivo: seed determinista: ~15 productos (blusas, jeans, vestidos, conjuntos…), ~70 variantes con tallas XS–XL y 28–36, colores, algunas agotadas; 25 clientes (mezcla minorista/mayorista); 20 pedidos repartidos en todos los estados, varios de hoy; ajustes de tienda.
  - Archivos: `src/data/mock/seed.ts`, fotos de placeholder (`public/demo/*.webp` livianas o URLs de placeholder).
  - Listo: el seed pasa la validación zod (test); hay al menos 2 pedidos por estado y 3 variantes con stock 0.

- [x] **1.4 Repositorios en memoria + hooks**
  - Objetivo: interfaces de repositorio, implementación mock con latencia simulada y `getRepositories()`; hooks base de React Query.
  - Archivos: `src/data/repositories.ts`, `src/data/mock/memoryRepos.ts`, `src/data/index.ts`, `src/features/*/hooks.ts` (solo lecturas básicas).
  - Listo: test del repo mock (crear cliente, transición de pedido con stock); la pantalla Inicio muestra temporalmente "15 productos · 25 clientes · 20 pedidos" leídos vía hooks.

### Fase 2 · Catálogo

- [x] **2.1 Lista de catálogo**
  - Objetivo: grilla 2 columnas con foto, nombre, precio, chips de tallas disponibles y badge "Agotado"; búsqueda + filtros (categoría, talla, color, "solo con stock") en BottomSheet.
  - Archivos: `features/catalog/pages/CatalogPage.tsx`, `components/ProductCard.tsx`, `components/CatalogFilters.tsx`, `logic.ts` (filtrado) + test.
  - Listo: buscar "jean" + filtro talla 30 muestra solo coincidencias con stock en 30; estado vacío con botón "Limpiar filtros".

- [x] **2.2 Detalle de producto y stock rápido**
  - Objetivo: foto grande, precios (minorista/mayorista), matriz talla × color con stock; tocar una celda abre Stepper para ajustar stock.
  - Archivos: `features/catalog/pages/ProductDetailPage.tsx`, `components/VariantMatrix.tsx`, `hooks.ts` (`useUpdateStock`).
  - Listo: ajustar stock se refleja al volver a la lista sin recargar; stock 0 se ve tachado; botón "Cotizar esta prenda" lleva al cotizador con la prenda precargada (puede ser stub hasta 4.2).

- [x] **2.3 Crear / editar producto con generador de variantes**
  - Objetivo: formulario en una pantalla: foto (subida local → object URL), nombre, categoría, precios; elegir tallas y colores con chips → genera combinaciones con stock inicial editable.
  - Archivos: `features/catalog/pages/ProductFormPage.tsx`, `components/VariantGenerator.tsx`, `logic.ts` (`generateVariants`) + test.
  - Listo: crear "Blusa lino" con 3 tallas × 2 colores genera 6 variantes y aparece primero en la lista; editar no duplica variantes existentes; validación zod con mensajes en español.

### Fase 3 · Clientes

- [x] **3.1 Directorio de clientes**
  - Objetivo: lista con búsqueda por nombre o teléfono, filtro por etiqueta, avatar con iniciales, talla habitual y última compra.
  - Archivos: `features/customers/pages/CustomersPage.tsx`, `components/CustomerRow.tsx`.
  - Listo: buscar por los últimos 4 dígitos encuentra al cliente; filtro "mayorista" funciona; botón WhatsApp por fila abre `wa.me`.

- [x] **3.2 Alta / edición rápida de cliente**
  - Objetivo: BottomSheet con nombre, teléfono, talla habitual, etiquetas, notas; normaliza teléfono y avisa duplicados.
  - Archivos: `features/customers/components/CustomerSheet.tsx`, `hooks.ts` (`useSaveCustomer`).
  - Listo: alta en ≤ 4 campos; teléfono duplicado muestra "Ya existe: <nombre>" con opción de abrirlo; el sheet es reutilizable desde el cotizador.

- [x] **3.3 Ficha de cliente con historial**
  - Objetivo: datos, etiquetas, total comprado, nº pedidos, saldo pendiente, historial de pedidos (con estado) y botones: WhatsApp, Nueva cotización.
  - Archivos: `features/customers/pages/CustomerDetailPage.tsx`, `logic.ts` (resumen de cliente) + test.
  - Listo: los totales coinciden con los pedidos del seed; "Nueva cotización" abre el cotizador con el cliente preseleccionado.

### Fase 4 · Cotizador rápido (corazón del producto)

- [x] **4.1 Estado del borrador de cotización**
  - Objetivo: store zustand del borrador: cliente, ítems (variante, qty), delivery, descuento, canal; precios mayoristas automáticos si el cliente es mayorista; usa `domain/pricing`.
  - Archivos: `features/quote/store.ts`, `features/quote/logic.ts` + tests.
  - Listo: tests: agregar misma variante suma qty; no permite qty > stock; cambiar a cliente mayorista recalcula precios; total = subtotal − descuento + delivery.

- [x] **4.2 Pantalla del cotizador**
  - Objetivo: selector de cliente (buscar o crear con `CustomerSheet`), buscador de prendas → sheet de talla/color (solo disponibles, talla habitual del cliente resaltada) → resumen editable con Stepper, delivery y descuento; total sticky abajo.
  - Archivos: `features/quote/pages/QuotePage.tsx`, `components/ProductPicker.tsx`, `components/VariantPicker.tsx`, `components/QuoteSummary.tsx`.
  - Listo: armar cotización de 2 prendas para cliente existente en ≤ 8 toques (contarlos y anotarlo en el commit).

- [x] **4.3 Mensaje de WhatsApp**
  - Objetivo: generar texto desde plantilla (saludo, lista de prendas con talla/color/cantidad/precio, delivery, total, datos de pago/apartado); botones "Copiar" y "Abrir WhatsApp" (`wa.me` con número del cliente, o sin número si no hay cliente).
  - Archivos: `src/lib/whatsapp.ts` + test, `features/quote/components/QuoteMessagePreview.tsx`.
  - Listo: tests con acentos, emojis y "&" codificados bien; el enlace abre WhatsApp con el texto en un celular real; copiar muestra toast.

- [x] **4.4 Guardar cotización como pedido**
  - Objetivo: acciones finales: "Guardar como Cotizado", "Apartar" (pide abono inicial opcional y fecha límite) y "Vendido/Entregado". Limpia el borrador y navega al pedido.
  - Archivos: `features/quote/pages/QuotePage.tsx`, `features/orders/hooks.ts` (`useCreateOrder`, `useTransitionOrder`).
  - Listo: "Apartar" descuenta stock (visible en catálogo); el pedido aparece en el embudo en la columna correcta con número correlativo.

### Fase 5 · Embudo de pedidos y apartados

- [x] **5.1 Vista de embudo**
  - Objetivo: pestañas/segmentos por estado con conteo y monto (Preguntó · Cotizado · Apartado · Entregado), lista de tarjetas (cliente, prendas resumidas, total, antigüedad); scroll horizontal con snap como alternativa en pantallas anchas.
  - Archivos: `features/orders/pages/OrdersPage.tsx`, `components/OrderCard.tsx`, `components/StatusTabs.tsx`.
  - Listo: conteos y montos coinciden con el seed; la pestaña activa se conserva en la URL (`?estado=apartado`).

- [x] **5.2 Detalle de pedido y transiciones**
  - Objetivo: detalle con ítems, totales, pagos, historial de estado; botón principal "Mover a <siguiente estado>" + menú con "Cancelar"; WhatsApp al cliente con el resumen.
  - Archivos: `features/orders/pages/OrderDetailPage.tsx`, `components/StatusActions.tsx`.
  - Listo: cada transición del §6 funciona desde la UI con confirmación; error de stock insuficiente se muestra claro; cancelar un apartado devuelve stock.

- [x] **5.3 Abonos y seguimiento de apartados**
  - Objetivo: registrar abonos (monto, método), saldo pendiente, fecha límite con badge "Vence hoy / Vencido"; botón "Recordar pago" que genera mensaje de cobro por WhatsApp; al completar el pago sugerir "Marcar entregado".
  - Archivos: `features/orders/components/PaymentSheet.tsx`, `components/ReservationStatus.tsx`, `lib/whatsapp.ts` (plantilla de cobro) + test.
  - Listo: abono no puede exceder el saldo; el saldo se actualiza en detalle, tarjeta y ficha del cliente.

- [x] **5.4 Registro rápido de consulta ("Preguntó")**
  - Objetivo: acción en 3 toques desde Pedidos/Inicio: prenda + talla (+ cliente opcional) → crea pedido `inquiry`. Alimenta "tallas más consultadas".
  - Archivos: `features/orders/components/QuickInquirySheet.tsx`.
  - Listo: registrar consulta sin cliente funciona; aparece en "Preguntó" y luego puede convertirse a cotización (abre cotizador precargado).

### Fase 6 · Panel del día

- [x] **6.1 Cálculo de métricas**
  - Objetivo: funciones puras: ventas cerradas hoy (cantidad y monto), dinero en apartados, por cobrar, apartados por vencer (≤ 2 días), tallas más consultadas (top 5, hoy / 7 días), stock bajo (≤ 2 unidades).
  - Archivos: `features/dashboard/logic.ts` + test, `data/repositories.ts` (`MetricsRepo`), mock.
  - Listo: tests con fecha fija (fake timers) dan los valores esperados del seed.

- [x] **6.2 Pantalla Inicio**
  - Objetivo: tarjetas KPI, barras simples de tallas (CSS, sin librería de gráficos), lista "Apartados por vencer" y "Stock bajo", accesos rápidos (Cotizar, Registrar consulta, Nuevo cliente).
  - Archivos: `features/dashboard/pages/DashboardPage.tsx`, `components/KpiCard.tsx`, `components/SizeBars.tsx`.
  - Listo: cerrar una venta en el cotizador actualiza el panel al volver, sin recargar; carga con skeleton.

### Fase 7 · Pulido y validación de la demo

- [x] **7.1 Ajustes y modo demo**
  - Objetivo: pantalla Ajustes (nombre tienda, moneda, delivery por defecto, días de apartado, plantilla de mensaje, datos de pago); persistencia opcional del mock en `localStorage`; botón "Reiniciar demo".
  - Archivos: `features/settings/pages/SettingsPage.tsx`, `data/mock/persistence.ts`.
  - Listo: cambiar moneda cambia el formato en toda la app; recargar conserva cambios; "Reiniciar demo" vuelve al seed.

- [x] **7.2 Smoke test E2E + revisión móvil**
  - Objetivo: Playwright (viewport iPhone) recorre: crear cliente → cotizar 2 prendas → apartar → abonar → entregar → ver panel. Revisión de tap targets, foco y textos.
  - Archivos: `playwright.config.ts`, `tests/e2e/sales-flow.spec.ts`.
  - Listo: `npm run test:e2e` pasa en local; lista de problemas de UX encontrados anotada en "Pendientes".

- [x] **7.2b Botón "Nuevo cliente" en Clientes** (hallazgo de 7.2)
  - Objetivo: poder crear un cliente desde la pantalla Clientes: botón junto al título y acción en el estado vacío, reutilizando `CustomerSheet` (sin cambios en dominio ni datos).
  - Archivos: `features/customers/pages/CustomersPage.tsx`, `tests/e2e/sales-flow.spec.ts`.
  - Listo: crear un cliente desde Clientes lo muestra en la lista; con 0 clientes el estado vacío ofrece la acción; teléfono duplicado ofrece abrir al existente.

- [x] **7.3 PWA y deploy de la demo** (parte de código; el deploy es 7.3b)
  - Objetivo: manifest + íconos + `vite-plugin-pwa` (instalable, cache de assets); deploy en Vercel con `VITE_DATA_SOURCE=mock`.
  - Archivos: `vite.config.ts`, `public/manifest.webmanifest`, `public/icons/*`.
  - Listo: URL pública abre en celular, se instala en pantalla de inicio, Lighthouse móvil ≥ 90 en Performance y Accesibilidad.

- [x] **7.3b Deploy de la demo en Vercel** (lo hace la persona dueña del repo)
  - Objetivo: conectar `nestorch666/proyecto` en vercel.com (Add New → Project, framework Vite; `vercel.json` ya fija `VITE_DATA_SOURCE=mock`, el rewrite SPA y las cabeceras de caché).
  - Listo: la URL pública abre en el celular, "Añadir a pantalla de inicio" instala la app con el ícono "CT" y Lighthouse móvil sobre esa URL da ≥ 90 en Performance y Accesibilidad (local: 98 / 100). Hecho: https://crm-tienda-one.vercel.app — Lighthouse móvil 99 / 100 / 100 (Performance / Accesibilidad / Buenas prácticas); instalable y operativa sin red. Falta solo confirmar la instalación en el celular real (7.4).

- [ ] **7.4 Validación con tienda real (sin código)**
  - Objetivo: sesión de 30 min con 1–2 vendedoras usando la demo; medir tiempo de cotización y anotar fricciones.
  - Archivos: `docs/validacion-demo.md`.
  - Listo: hallazgos priorizados; tareas de ajuste agregadas a este plan antes de iniciar la Etapa 2.

---

## ETAPA 2 — MVP con Supabase

- [x] **8.1 Proyecto Supabase y esquema** (migración validada con `supabase db reset` real)
  - Objetivo: Supabase CLI, migración inicial: `stores`, `store_members`, `products`, `variants`, `customers`, `orders`, `order_items`, `payments`, `settings`; enums de estado; `store_id` en todas las tablas; índices (teléfono, estado, fechas); `updated_at` por trigger.
  - Archivos: `supabase/config.toml`, `supabase/migrations/0001_init.sql`, `src/data/supabase/types.ts` (generado).
  - Listo: `supabase db reset` aplica sin errores en local; tipos generados compilan.
  - Hecho: `supabase/config.toml` (project_id `crm-tienda`), `0001_init.sql` (9 tablas, 4 enums, `store_id` + FKs compuestas `(store_id, id)`, índices, trigger `updated_at`, RLS activada **sin políticas** hasta 8.2), `seed.sql` vacío, `src/data/supabase/types.ts` (generado con `npm run db:types`), scripts `db:*`, `.env.example` y un test (`schema.test.ts`) que falla si SQL/tipos se desalinean de `domain/schemas.ts`. Probada (restricciones, aislamiento entre tiendas, cascadas, trigger) en PostgreSQL 16 de prueba y en la imagen real de Supabase (PostgreSQL 17.11).
  - Decisiones: dinero en `bigint` (centavos); `stores.last_order_number` es el contador del correlativo (lo incrementa la RPC de 8.2; el cliente formatea `#0042`); `stores.timezone` (default `America/Managua`) para 8.7; `settings` 1:1 con `StoreSettings` (el nombre vive en `settings.store_name`); `store_members.role` (`owner`/`seller`) ya previsto; borrar un cliente deja el pedido sin cliente; una variante vendida no se puede borrar. `@supabase/supabase-js` **no** se instala aún (primer uso en 8.3/8.4); la CLI se usa con `npx supabase@2.122.1` (sin dependencia nueva: su postinstall descarga un binario y no queremos eso en el build de Vercel).

- [x] **8.1b Verificar `supabase db reset` en local (Docker)**
  - Objetivo: correr `npm run db:reset` con Docker y confirmar que `0001_init.sql` aplica en la imagen real de Supabase (con su `auth` real); si `supabase gen types --local` difiere de `types.ts`, quedarse con la salida de la CLI.
  - Requisito: máquina con Docker y acceso a los registros de imágenes (`ghcr.io`, `docker.io`), p. ej. el equipo de la persona dueña del repo; o un proyecto Supabase en la nube (`supabase db push`).
  - Listo: `npm run db:reset` termina sin errores y `npm run db:types` no deja cambios en git.
  - Hecho: con Docker y acceso a `ghcr.io` (+ `pkg-containers.githubusercontent.com`), `supabase start` + `supabase db reset` aplican `0001_init.sql` y el seed sin errores sobre PostgreSQL 17.11 de Supabase; las 9 tablas con RLS activada; la batería de restricciones da el mismo resultado que en PG 16; `supabase gen types --local` reemplazó a nuestro generador (se eliminó `scripts/`) y `npm run db:types` es idempotente. Nota: la CLI descarga también las imágenes de otros servicios aunque se excluyan con `-x`; para 8.2 basta la base (`npm run db:reset`).

- [x] **8.2a Políticas RLS por membresía de tienda**
  - Hecho: `supabase/migrations/0002_rls.sql` (helpers `is_store_member/is_store_owner` SECURITY DEFINER con `search_path=''`; GRANTs por tabla/columna como defensa en profundidad; políticas solo `TO authenticated`, anon sin acceso) y `supabase/tests/rls.test.sql` (pgTAP, 69 aserciones como usuarios suplantados: aislamiento de lectura y escritura entre tiendas, anon, usuario sin tienda, owner vs seller). Verificado contra Postgres real: `npm run db:reset` + `npm run db:test` → 69/69. Pruebas validadas con mutaciones (política abierta, DELETE abierto, anon con SELECT, helper siempre true, seller como owner → todas detectadas).
  - Decisiones: `orders`, `order_items` y `payments` son solo lectura para clientes (escritura únicamente vía RPC SECURITY DEFINER de 8.2b); sin DELETE salvo `store_members`; solo owner gestiona miembros y `stores.timezone`; `store_id` y `last_order_number` no son modificables por clientes. Nuevo script `npm run db:test`; `types.ts` regenerado (incluye los helpers).
- [x] **8.2b Funciones atómicas (RPC) y número de pedido** (con esto queda completa la 8.2)
  - Hecho: `supabase/migrations/0003_rpc.sql` con `create_order`, `update_order`, `transition_order` y `add_payment` (SECURITY DEFINER, `search_path=''`, solo `authenticated`/`service_role`; helpers en el esquema privado `app_private`). Replican el mock: transiciones del embudo, descuento/devolución de stock, precio mayorista (≥ 3 prendas o etiqueta) con `priceOverride` primero, descuento (monto/porcentaje) acotado al subtotal, `dueDate` = hoy + `reservation_days`, abono inicial ≤ total, abono ≤ saldo y no en cancelados. Correlativo por tienda con `stores.last_order_number` (sin huecos: si falla, se revierte).
  - Errores tipados (message = código, detail = JSON/texto): `insufficient_stock` (`{"shortages":[{variantId,requested,available}]}`), `invalid_transition` (`{from,to}`), `invalid_payment`, `invalid_input`, `not_found` (también para pedidos de otra tienda, sin filtrar existencia) y `forbidden` (42501). Cada función devuelve el id del pedido; el repositorio de Supabase (8.5) lo lee después y traduce los códigos a `OrderTransitionError`/`InvalidPaymentError`/`NotFoundError`.
  - Concurrencia: bloqueo en orden fijo (pedido → variantes por id → fila de la tienda), sin interbloqueos. Pruebas: `supabase/tests/rpc.test.sql` (pgTAP, 51 aserciones: precios, stock, transiciones, abonos, `update_order`, aislamiento entre tiendas, anon) y `supabase/tests/concurrency.sh` (sesiones reales en paralelo: dos apartados de la última unidad → gana uno y el otro espera el bloqueo y falla con `insufficient_stock`; 8 `create_order` simultáneos → 1 éxito; 12 cotizaciones simultáneas → números 1..12 sin repetir; pedidos con variantes en orden opuesto → sin deadlock). Validado con mutaciones (sin `FOR UPDATE` la prueba de concurrencia falla).
  - Verificado: `npm run db:reset`, `npm run db:test` (120/120: RLS 69 + RPC 51), `npm run db:test:concurrency`, typecheck, lint, test y build. `types.ts` regenerado (incluye las funciones).
  - Nota para 8.5: el contrato del repo trata `transition` y `update` con los mismos errores que el mock; `create_order` recibe `p_store_id` (la tienda activa del usuario, 8.3).

- [x] **8.3 Autenticación y onboarding**
  - Objetivo: login con código OTP de 6 dígitos por correo; en el primer ingreso crear tienda y ajustes; rutas protegidas; cerrar sesión.
  - Hecho: `0004_onboarding.sql` (`create_store(nombre, moneda, idioma, zona)`: tienda + ajustes + membresía `owner` en una transacción; una tienda por persona; errores `forbidden`/`already_has_store`/`invalid_input`) con `supabase/tests/onboarding.test.sql` (17 aserciones; `db:test` = 137). Dependencia nueva **`@supabase/supabase-js`** (cliente oficial de Auth/PostgREST; sin ella habría que reimplementar sesión, renovación de tokens y llamadas). `src/lib/supabase.ts` (cliente perezoso + `authEnabled`), `src/features/auth/` (`logic.ts` + tests, `hooks.ts`, `LoginPage` correo→código con reenvío a 30 s, `OnboardingPage` nombre+moneda con zona horaria del dispositivo, `AuthGate`/`GuestGate`, `SignOutButton` en el header, `StoreReadyPage`). Con `VITE_DATA_SOURCE=mock` no cambia nada (demo, E2E y Vercel igual).
  - Verificado de punta a punta con Supabase local real (Auth + Mailpit + PostgREST) y navegador a 390×844: redirección sin sesión, correo inválido, código incorrecto, alta de tienda (datos guardados con rol `owner`), persistencia al recargar, `/acceso` y `/bienvenida` con tienda → inicio, cerrar sesión, segundo ingreso directo.
  - Decisiones: OTP en vez de enlace (el enlace abre otro navegador y rompe la PWA); en cuentas nuevas Supabase usa la plantilla *Confirm sign up*, por eso hay que poner `{{ .Token }}` en **dos** plantillas (`supabase/templates/magic_link.html`, ya enlazada en `config.toml`). El Inicio en modo Supabase es provisional (`StoreReadyPage`) hasta conectar los repos (8.4–8.6; `getRepositories()` aún lanza para `supabase`). `useActiveStore()` expone `storeId` para 8.4+ y `create_order`.
  - Pendiente de la persona: crear las tablas en la nube y configurar plantillas/variables → `docs/supabase-nube.md`. El correo integrado de Supabase tiene un límite muy bajo por hora; configurar SMTP propio antes de invitar a más gente.

- [x] **8.4 Repositorio de catálogo + fotos**
  - Objetivo: `ProductsRepo` en Supabase; subir fotos a Storage con compresión en el cliente (WebP, ≤ 1200 px).
  - Hecho: `src/data/supabase/` → `productsRepo.ts` (list/get con variantes embebidas, `save` = insert/update sin `upsert` porque las columnas protegidas de 0002 lo impiden, `updateStock`), `settingsRepo.ts` (incluido aquí porque el catálogo formatea dinero con los ajustes), `mappers.ts` (fila ↔ dominio con zod), `context.ts` (`getActiveStoreId`, cacheado por sesión), `photos.ts`; `src/lib/image.ts` (`fitWithin` + `compressPhoto`, respeta EXIF); `data/index.ts` conecta products y settings en modo `supabase` (customers/orders/metrics fallan con mensaje claro hasta 8.5–8.7). `0005_storage.sql`: bucket público `product-photos` (1 MiB, solo webp/jpeg/png), carpeta = id de tienda, solo miembros escriben (`can_write_store_photo`), + `storage.test.sql` (13 aserciones; `db:test` = 150).
  - **`features/catalog/pages` sin cambios**: el formulario sigue entregando la URL local (`blob:`) de la foto y el repo la detecta, comprime y sube al guardar; al reemplazarla borra la anterior.
  - Decisiones: bucket **público** (la foto se manda por WhatsApp; nombres con UUID aleatorio, no listables sin sesión); en `photo_url` se guarda la URL pública completa; guardar producto + variantes son pasos sueltos (no una RPC): si algo falla a medias, reintentar converge porque los ids son los mismos.
  - Verificado con Supabase local real (Auth + Storage + navegador 390×844): alta de prenda con foto 3000×2000 PNG (3016 KB → 1200×800 WebP 164 KB), URL pública abre sin sesión, precio exacto en centavos tras recargar, edición con foto vertical (1000×1500 → 800×1200) que borra la anterior, ajuste de stock y de ajustes de tienda persistentes.
  - Pendiente de la persona: ejecutar `0005_storage.sql` en el SQL Editor de la nube (ver `docs/supabase-nube.md`).

- [x] **8.5 Repositorio de clientes**
  - Archivos: `src/data/supabase/customersRepo.ts`.
  - Listo: alta, edición, búsqueda y duplicados funcionan contra la BD (restricción única `store_id + phone`).
  - Hecho: `customersRepo.ts` (`list` en orden alfabético "es" como el mock, `get`, `findByPhone`, `save`), mapeos `customerFromRow/ToInsert/ToUpdate` en `mappers.ts` (+ tests) y conexión en `data/index.ts`. `save` normaliza a E.164 (`InvalidPhoneError`), avisa antes con `DuplicatePhoneError(existente)` y, si otra persona guarda el mismo teléfono a la vez, traduce el error 23505 de la restricción única al mismo `DuplicatePhoneError`; editar conservando el propio teléfono no es duplicado. Update sin `upsert` (columnas protegidas de 0002). `features/customers/*` sin cambios.
  - Alcance real: la **búsqueda** (nombre sin acentos o dígitos del teléfono) y el **resumen de historial** (última compra, saldo pendiente, total comprado) son lógica de cliente (`features/customers/logic.ts`) sobre `customers.list()` y los pedidos; la búsqueda ya funciona contra la BD, pero el resumen mostrará "Sin compras" hasta conectar los pedidos en **8.6** (la lista y la ficha no se rompen mientras tanto).
  - Verificado con Supabase local real (Auth + navegador 390×844): alta de 3 clientes (orden "Ana, Beto, Édgar"), búsqueda "perez" y "0011", "Sin resultados", duplicado escrito distinto (`505-88123456` → "Ya existe: Ana Pérez") con botón Abrir, edición con nota persistente, cambio a teléfono ajeno → "Ya existe: Beto Ruiz", segunda tienda no ve clientes ajenos y puede repetir teléfono.

- [x] **8.6 Repositorio de pedidos y pagos**
  - Objetivo: crear pedido con ítems (snapshot de precio), transiciones y abonos vía RPC.
  - Archivos: `src/data/supabase/ordersRepo.ts`.
  - Listo: el flujo completo de la Fase 4–5 funciona contra la BD; stock consistente tras cancelar.
  - Hecho: `ordersRepo.ts` (`create/update/transition/addPayment` solo vía las RPC de 0003, que devuelven el id y el repo relee el pedido; `list/get/listPayments` son consultas con RLS), `orderErrors.ts` (`translateRpcError`: `insufficient_stock`/`invalid_transition` → `OrderTransitionError` con el detalle validado con zod, `invalid_payment` → `InvalidPaymentError`, `not_found` → `NotFoundError`; lo demás se devuelve tal cual), mapeos en `mappers.ts` (`#0042` ↔ entero, ítems con snapshot en orden de posición, `CreateOrderInput` → JSON de la RPC) y conexión en `data/index.ts`. Hooks y pantallas sin cambios. 9 pruebas unitarias nuevas de errores y mapeos (`npm test` = 247).
  - Verificado con Supabase local real (Auth + navegador 390×844): cotizar a una clienta con 2 prendas y apartar con abono (Pedido #0001, total C$180.00 calculado por la BD, Pagado C$100.00, stock 3→2 y 1→0), abonar el saldo ("Pago completo", 2 pagos), entregar (saldo C$0.00, sin tocar stock), historial del cliente (la lista deja de decir "Sin compras"; la ficha muestra total C$180.00, 1 pedido y #0001 Entregado), apartar y cancelar devuelve stock (1→2), y fallo limpio sin stock: tercer apartado de una prenda agotada → "No hay stock suficiente. Camisa Lino (M, Negro): pediste 1 y quedan 0.", el pedido sigue Cotizado, stock en 0 y sin pagos extra; correlativo sin huecos.

- [x] **8.7 Métricas en BD**
  - Objetivo: RPC `dashboard_metrics(store_id, tz)` que replique `features/dashboard/logic.ts`.
  - Archivos: `supabase/migrations/0006_metrics.sql`, `src/data/supabase/metricsRepo.ts`.
  - Listo: mismos números que el cálculo en cliente para un dataset de prueba; zona horaria de la tienda respetada.
  - Hecho: `0006_metrics.sql` → `dashboard_metrics(p_store_id, p_tz default null)` (`security invoker`, exige miembro de la tienda; `tz` = la de la tienda salvo que se pase otra, validada contra `pg_timezone_names`). La BD calcula los agregados en la zona de la tienda (ventas de hoy por `status_changed_at`, apartados y por cobrar, vencimientos ≤ 2 días, conteo de tallas hoy/7 días, stock ≤ 2 de productos activos); el cliente aplica orden y top 5 con las mismas funciones puras de `domain/metrics.ts` (`rankSizes`, `sortDueSoon`, `sortLowStock`), así hay una sola regla. `src/data/supabase/metricsRepo.ts` + `metricsMapper.ts` (zod) conectados en `data/index.ts`; ya no queda ningún repo pendiente y se eliminó la pantalla provisional `StoreReadyPage` (el Inicio es el mismo en ambos modos).
  - Pruebas: `metrics.test.sql` (pgTAP, 21 aserciones, validadas con mutantes: UTC, ≤ 3 días, semana de 8 días, sin filtro de activos, ventas por `created_at`, stock `< 2`, saldo sin tope, etc.); `metricsMapper.test.ts`; `npm run db:test:parity` compara la RPC con `computeDashboard` sobre datasets aleatorios en 6 zonas horarias (Managua, Kiritimati, Pago_Pago, Madrid, Kolkata, New_York) con la zona del dispositivo distinta a propósito (control negativo: falla si se usa la del dispositivo).
  - Verificado con Supabase local en 390×844 (dispositivo en `Pacific/Kiritimati`): Ventas de hoy C$100.00 · 1 venta, En apartados C$180.00 · 1 pedido, Por cobrar C$80.00, tallas M 3 / L 1, stock bajo (Falda agotada, Camisa queda 1), sin errores de JS.
  - Nota: para la nube hay que pegar `0006_metrics.sql` en el SQL Editor de Supabase.

- [x] **8.8 Importación inicial**
  - Objetivo: importar catálogo y clientes desde CSV (plantilla descargable) con vista previa y errores por fila.
  - Archivos: `src/features/settings/components/CsvImport.tsx`, `logic.ts` + test.
  - Listo: CSV de 100 variantes y 200 clientes se importa en < 10 s sin duplicados.
  - Hecho: lógica pura en `features/settings/logic.ts` (`parseCsv`: `,` `;` tab, comillas, saltos de línea en campos, BOM, y `decodeCsvBytes` con respaldo Windows-1252; `parseCsvMoney` a centavos enteros; `planCatalogImport` y `planCustomersImport` con Zod, mensajes en español con número de fila de la hoja, agrupación de variantes por producto, teléfono E.164 con `lib/phone.ts` y duplicados dentro del archivo y contra lo existente) con 49 tests. `CsvImport.tsx` en un BottomSheet desde Ajustes ("Importar desde CSV"): plantillas descargables (`;`, con BOM), vista previa con Listas / Con error / Repetidas, lista de filas y botón fijo "Importar N filas". Contrato nuevo: `ProductsRepo.importCatalog(plan)` y `CustomersRepo.importMany(customers)` (mock y Supabase); hooks `useImportCatalog` / `useImportCustomers`.
  - Reglas acordadas: el archivo se escribe **todo o nada** (una transacción: `0007_import.sql` → `import_catalog` e `import_customers`, `security invoker`, exigen ser miembro, máx. 2000 filas, `on conflict do nothing` ⇒ reintento sin duplicar); los duplicados se omiten y se informan (cliente: mismo teléfono; catálogo: producto + talla + color, sin acentos ni mayúsculas; si el producto ya existe solo se agregan las variantes nuevas y no se tocan sus precios ni el stock existente). Las filas con error de formato también se omiten y se listan antes de confirmar. Sin fotos.
  - Pruebas: `import.test.sql` (pgTAP, 21 aserciones: permisos, tienda ajena, atomicidad, reintento, FK entre tiendas; validadas con 4 mutantes), pruebas del mock (atomicidad), e2e. En el navegador 390×844 (mock y Supabase local) con 100 variantes + 5 filas malas/repetidas y 200 clientes + 2: importación en < 1 s, BD con 20 productos, 100 variantes, 200 clientes y 0 teléfonos duplicados; reimportar el mismo archivo deja 0 filas por importar.
  - Nota: para la nube hay que pegar `0007_import.sql` en el SQL Editor de Supabase.

- [x] **8.9a Producción: preparación en el repo**
  - Objetivo: dejar el repo listo para desplegar y operar (decisiones: directo a producción con el proyecto de Supabase ya creado, sin staging aparte; sin Sentry por ahora; dominio `*.vercel.app`).
  - Hecho: `docs/operacion.md` (mapa del sistema, despliegue, variables por entorno, copias de seguridad con `pg_dump` y restauración, rollback, checklist de soporte por síntoma, operaciones SQL comunes, checklist de salida y registro de incidencias). `vercel.json`: se quita `build.env` (el modo lo decide Vercel: Production = `supabase`, Preview = demo) y se agregan cabeceras de seguridad (CSP restrictiva con `https://*.supabase.co`, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, HSTS). `.env.example` documentado (incluye variables de las pruebas de humo). Pantalla de error global (`ErrorScreen`, `ErrorBoundary` de rutas y de la raíz; detecta "archivos viejos tras desplegar" y ofrece Recargar; 404 amable) con tests de `describeError`. PWA con `registerType: "prompt"` y aviso "Hay una versión nueva" (`UpdatePrompt`, revisa cada hora). `npm run test:smoke` (`playwright.smoke.config.ts`, `tests/smoke/`): contra una URL desplegada revisa acceso, rutas protegidas, manifest/SW, cabeceras y que Supabase sin sesión no entregue datos ni funciones; contra Supabase local suma el flujo completo con registro por código.
  - Verificado: app construida en modo Supabase y servida con las cabeceras reales de `vercel.json` (con el host local en la CSP): importación, catálogo, clientes e Inicio sin una sola violación de CSP; service worker registrado bajo la CSP; 404 con sesión, chunk inexistente → "Hay una versión nueva" + Recargar, y aviso de actualización de la PWA (aparece solo con la página ya controlada por el SW, se descarta y el botón mide ≥ 44 px); pruebas de humo en verde contra Supabase local.
  - Nota: las cabeceras de Vercel no se pueden probar desde aquí; la prueba de humo con `SMOKE_URL` las comprueba tras el primer despliegue.

- [ ] **8.9b Producción: despliegue y tienda piloto** (la hace una persona; sigue `docs/operacion.md` §3 y §9)
  - Objetivo: migraciones 0006 y 0007 en la nube, variables de Production en Vercel, pruebas de humo contra la URL real, copias de seguridad activas y una tienda piloto usando la app (= tarea 7.4).
  - Listo: tienda piloto usando la app en producción una semana; incidencias anotadas en `docs/operacion.md`.
  - Avance (hecho por la persona dueña): migraciones 0006 y 0007 aplicadas en la nube, variables de Production configuradas en Vercel, pruebas de humo (`npm run test:smoke` con `SMOKE_URL`) ejecutadas y copias de seguridad activas.
  - Falta: prueba manual del flujo completo en producción (§9), restauración de prueba de un `pg_dump` en un proyecto aparte (checklist de salida) y la semana con la tienda piloto. La sesión de validación (7.4) queda pendiente por decisión de la persona; la piloto depende de ella.

---

## ETAPA 3 — Catálogo público con solicitud de pedido

Link público por tienda (`/c/:slug`) donde la clienta ve las prendas, elige talla, color y cantidad, deja nombre y teléfono, y la solicitud entra al CRM como pedido `inquiry` (canal `catalogo`) listo para cotizar. Se hace como las etapas anteriores: primero en mock (9.1–9.4), luego Supabase (9.5–9.6) y producción (9.7).

Decisiones acordadas:
- **Opción A + lo bueno de B**: la solicitud se guarda sola en el CRM y la confirmación ofrece además "Avisar por WhatsApp" (`wa.me` de la tienda con el resumen).
- Se muestran **todas las prendas activas** con su **precio de venta** (minorista). Nunca el precio mayorista, el stock exacto, clientes ni pedidos.
- Cada talla/color se ve **Disponible** o **Agotado** (agotado tachado y no seleccionable).
- **Cantidad por presentación**: Unidad (1) · Tercio (3) · Media docena (6) · Docena (12), más cuántas de esa presentación (ej. "2 docenas" = 24 prendas). Se guarda la presentación elegida **y** las unidades, para que la tienda vea exactamente lo que pidió la clienta.
- Cada presentación es de **una misma talla y color** (una docena surtida = varias líneas).
- El catálogo muestra el precio "c/u" **sin total**, con la nota "Por cantidad te damos precio especial" (el mayorista se aplica al cotizar).
- La solicitud **no aparta stock** (es una consulta); el texto lo aclara: "Te escribiremos para confirmar".
- Seguridad: el rol anónimo sigue sin leer tablas; solo dos RPC públicas (`public_catalog`, `submit_catalog_request`). Si el teléfono ya es cliente, el pedido se vincula **sin modificar sus datos**; si no, nombre y teléfono quedan en el pedido con botón "Guardar como cliente".
- Anti-spam: campo trampa, máx. 10 líneas y 240 unidades por solicitud, máx. ~3 solicitudes por teléfono por hora (en la BD). Captcha solo si aparece abuso.
- Aviso de privacidad de una línea en el formulario.

### Fase 9 · Catálogo público

- [x] **9.1 Dominio y reglas**
  - Objetivo: esquemas zod **nuevos** `PublicProduct`, `CatalogRequest`, `CatalogRequestItem` (variantId, `pack`: `unit` | `third` | `half_dozen` | `dozen`, `packCount`); `packUnits(pack)` y unidades = `packCount × packUnits`; etiquetas ("Unidad", "Tercio", "Media docena", "Docena") en `labels.ts`; "Mi selección" (misma talla/color/presentación suma, tope 20); validación pura (nombre, teléfono E.164, 1–10 líneas, ≤ 240 unidades, `packCount` 1–20); reglas del `slug` de la tienda; texto de cantidad legible ("2 docenas (24 u.)").
  - Archivos: `src/domain/schemas.ts` (solo esquemas nuevos; **no** se tocan `Order`, `OrderItem`, `StoreSettings` ni los canales, porque `data/supabase/schema.test.ts` exige que dominio y SQL coincidan: eso va en 9.2 junto con su migración), `src/domain/labels.ts`, `src/features/publicCatalog/logic.ts` + test.
  - Listo: tests de unidades por presentación, límites, teléfono, slug y textos en singular/plural.
  - Hecho: esquemas `PublicProduct`/`PublicVariant` (sin stock ni mayorista), `CatalogRequest`/`CatalogRequestItem`, `CATALOG_PACKS` y `CATALOG_LIMITS` en `schemas.ts`; `CATALOG_PACK_LABELS` y `CATALOG_PRICE_NOTE` en `labels.ts`; `features/publicCatalog/logic.ts` (`packUnits`, `itemUnits`, `totalUnits`, `describeQuantity`, `addToSelection`, `setLineCount`, `validateCatalogRequest` con teléfono E.164 y campo trampa, `slugify`, `validateSlug`, `RESERVED_SLUGS`). 32 tests nuevos (`npm test` = 333), validados con mutantes (docena = 10 y tope de 240 con holgura → fallan).
  - Decisiones: el campo trampa se llama `website` y, si viene lleno, la validación responde `bot: true` sin mensajes de error (se descarta en silencio). `setLineCount` acota por línea (20) y por total (240 u.) pero deja al menos 1. `RESERVED_SLUGS` incluye las rutas actuales de la app; si se agrega una ruta de primer nivel, añadirla ahí.

- [x] **9.2 Contrato de datos y mock**
  - Objetivo: `PublicCatalogRepo` (`getCatalog(slug)`, `submitRequest(slug, input)`); en el mock la solicitud crea un `inquiry` con contacto, marca "nuevo" y la presentación por ítem (el `qty` del ítem = unidades); `OrderItem` gana `pack?`/`packCount?` opcionales; `Order` gana canal `catalogo`, `contactName?`, `contactPhone?`, `seenAt?`; ajustes: `catalogEnabled` y `slug`. **Migración `0008_catalog_columns.sql`** con solo esas columnas, el valor `catalogo` del enum y `stores.slug`, para que `schema.test.ts` siga en verde.
  - Archivos: `src/data/repositories.ts`, `src/data/mock/*`, `src/domain/schemas.ts`, `src/domain/labels.ts` (etiqueta "Catálogo"), `supabase/migrations/0008_catalog_columns.sql`, `src/data/supabase/types.ts`.
  - Listo: `npm test` (incluido `schema.test.ts`) en verde; test del mock: la solicitud aparece en Preguntó con presentación y unidades; teléfono existente se vincula sin cambiar sus datos; catálogo desactivado → no encontrado.
  - Hecho: dominio — canal `catalogo`; `OrderItem.pack/packCount`; `Order.contactName/contactPhone/seenAt`; `StoreSettings.catalogEnabled/slug/whatsappPhone` (todo opcional o con valor por defecto: los datos guardados antes siguen cargando); `CATALOG_PACK_UNITS` y el tope de 240 unidades ahora viven en el esquema (una sola regla; `logic.ts` de 9.1 la reutiliza); `PublicCatalogSchema` y `CatalogReceiptSchema`. Contrato `PublicCatalogRepo` (`getCatalog`, `submitRequest`) en `Repositories.publicCatalog`. Mock: `getCatalog` devuelve solo prendas activas con precio de venta y disponible/agotado (sin stock, mayorista ni `priceOverride`); `submitRequest` crea un `inquiry` canal `catalogo` con presentación y unidades (2 docenas = `qty` 24), precio de venta, contacto y sin `seenAt`; no toca el stock; vincula al cliente si el teléfono existe sin modificarlo y no crea clientes; campo trampa lleno = responde igual y no guarda; `orders.update` conserva el contacto al convertir la solicitud en cotización. La semilla de la demo trae el catálogo activo en `/c/tienda-demo` (WhatsApp de la tienda `+50588880000`). Supabase: `0008_catalog_columns.sql` (enum `catalogo` y `catalog_pack`; `settings.catalog_enabled/slug/whatsapp_phone`; `orders.contact_name/contact_phone/seen_at`; `order_items.pack/pack_count` con restricción de que `qty` = cantidad × unidades), mapeos en `mappers.ts` y `data/index.ts` con el repo público "no conectado" (9.6). `npm test` = 358.
  - Verificado: la migración aplicada sobre PostgreSQL 16 desechable (con `auth` y roles simulados) junto a 0001–0004 y 0006–0007; 25 comprobaciones SQL (slug único/formato, teléfono, nombre, consistencia de presentación, `anon` sin acceso, miembro solo en su tienda, `create_order` sigue funcionando y reserva stock); `types.ts` comparado con las columnas reales (0 diferencias). Pruebas del mock validadas con 6 mutantes (precio mayorista, sin vincular cliente, sin campo trampa, update que pierde el contacto, `qty` sin multiplicar, descuento de stock).
  - Decisiones y cambios respecto a lo planeado: (1) el link (`slug`) vive en `settings`, no en `stores`: es 1:1 con la tienda y así encaja con `schema.test.ts` y con los permisos de edición de ajustes. (2) Se agregó `whatsappPhone` (WhatsApp de la tienda): hacía falta para "Avisar por WhatsApp" y no existía en ningún lado. (3) El contacto se guarda siempre en el pedido (también si ya es cliente) para no perderlo si luego se borra el cliente. (4) El límite por teléfono (~3/hora) **no** se hizo en el mock; va en 9.5 y, como el mock es la especificación, también se agrega al mock en esa tarea.
  - Pendiente de la persona: correr `npm run db:reset`, `npm run db:test` (no había pgTAP aquí; el resto de pruebas SQL no se ejecutó) y `npm run db:types` en una máquina con Docker; `types.ts` se editó a mano y la salida de la CLI manda si difiere.

- [x] **9.3 Pantalla pública**
  - Objetivo: `/c/:slug` sin sesión ni barra inferior (chunk aparte, liviano): grilla con foto, nombre y precio, búsqueda y filtro de talla; hoja de prenda con talla/color (Disponible/Agotado), **chips de presentación** (Unidad por defecto) + Stepper de cuántas, mostrando "= N prendas" y "C$ precio c/u"; "Mi selección" editable; formulario nombre + teléfono; confirmación con "Avisar por WhatsApp".
  - Archivos: `src/features/publicCatalog/pages/*`, `components/*`, `hooks.ts`.
  - Listo: elegir 2 prendas en Unidad y enviar en ≤ 8 toques a 390 px; elegir "2 docenas" llega como 24 unidades; catálogo desactivado muestra "Catálogo no disponible".
  - Hecho: ruta `/c/:slug` fuera de `AuthGate`/`AppShell` (chunk aparte, ~6 kB gzip). `PublicCatalogPage` (encabezado fijo con nombre, nota de precio por cantidad, búsqueda y chips de talla; grilla de 2 columnas con "Disponible/Agotado"; estados de carga, vacío, sin resultados, "Catálogo no disponible" y error con "Reintentar"), `PublicProductSheet` (color, talla, presentación Unidad/Tercio/Media docena/Docena, Stepper y "= N prendas"; color preseleccionado y talla preseleccionada solo si hay una sola), `SelectionSheet` (líneas editables, total en prendas, nombre y teléfono, campo trampa, aviso de privacidad, confirmación con "Avisar por WhatsApp" y "Seguir viendo"). `hooks.ts` (`usePublicCatalog`, `useSubmitCatalogRequest`, que refresca los pedidos del CRM) y `useSelection.ts` (selección en `sessionStorage`, sobrevive a recargar y se borra al enviar). Lógica pura nueva en `logic.ts` (filtros, `groupByColor`, `indexCatalog`, `parseStoredSelection`, textos) y `buildCatalogRequestMessage` en `lib/whatsapp.ts` (sin precios ni totales). `npm test` = 378.
  - Verificado a 390×844 (Chromium, demo): 2 prendas en Unidad enviadas en **8 toques** (abrir, talla, agregar ×2; ver selección; enviar) **sin contar** escribir nombre y teléfono (en un celular real, enfocar cada campo suma 2 toques más); "2 docenas" llega como `qty` 24 con `pack: dozen, packCount: 2`; el pedido aparece en Pedidos → Preguntó (#0022); la selección sobrevive a recargar y queda vacía tras enviar; validación inline ("Escribe tu nombre", "Revisa tu número de teléfono"); ningún elemento táctil < 44 px, sin desborde horizontal y sin errores en consola. Pruebas de la lógica validadas con 5 mutantes. Los 15 E2E existentes siguen en verde.
  - Hallazgos al probar: (1) un `fieldset` con scroll horizontal ensanchaba la página a ~564 px (los `fieldset` tienen ancho mínimo = su contenido): se arregló con `min-w-0`; tenerlo presente en filas de chips con scroll. (2) El aviso "Agregado a tu selección" se acumulaba y tapaba el formulario y la confirmación: se quitó; la barra "Ver mi selección · N prendas" ya confirma el cambio.
  - Límites conocidos: con Supabase la pantalla muestra un error claro hasta 9.6; no hay límite de envíos en la demo (9.5); la tarjeta del pedido en el CRM aún dice "Sin cliente" y no muestra el nombre del contacto (9.4); la vista previa del link en WhatsApp es genérica (SPA).

- [x] **9.4a Recepción en el CRM: pedidos y cotización** (la 9.4 se dividió: esta parte es la que da más valor)
  - Objetivo: que la vendedora vea que llegó una solicitud, entienda qué pidieron y la convierta en cotización. Insignia con el conteo de nuevas en "Pedidos" de la barra inferior (se actualiza cada minuto); en la tarjeta del pedido, insignia "Nuevo" y el nombre del contacto en lugar de "Sin cliente"; en el detalle: contacto (nombre, teléfono y WhatsApp directo), cada prenda con su presentación ("2 docenas (24 u.)"), se marca como vista al abrirla, "Guardar como cliente" (hoja con nombre y teléfono precargados) o "Vincular con <cliente>" si ya existe uno con ese teléfono, y "Armar cotización" (ya existe) con el cliente preseleccionado por teléfono. Aviso de stock al cotizar con redacción "pidió 12, hay 5".
  - Contrato: `OrdersRepo.markSeen(orderId)` y `OrdersRepo.setCustomer(orderId, customerId)`. No se puede vincular el cliente con `update` porque este rehace las prendas y se perdería la presentación. Mock completo; en Supabase fallan con mensaje claro hasta 9.5 (funciones `mark_order_seen` y `set_order_customer`).
  - Marcar como vista: `seenAt` lo escribe `markSeen`. Convertir en cotización (`orders.update`) reemplaza los ítems: la presentación por línea se pierde, el contacto, el canal y el cliente se conservan. El precio mayorista se aplica en la cotización con la regla actual (≥ 3 prendas o etiqueta).
  - Archivos: `features/orders/*`, `features/customers/components/CustomerSheet.tsx` (teléfono inicial), `features/quote/*`, `app/AppShell.tsx`, `data/*` + tests (lógica, mock y un E2E de demo).
  - Hecho: insignia "Nuevo" y contador en Pedidos, sección Contacto (llamar, WhatsApp, vincular/guardar cliente), cotización con el contacto, marcado como vista al abrir. Verificado: typecheck, lint, 390 tests, build y 17 e2e (2 nuevos, con mutación que los hace fallar); 390×844 sin desborde ni errores de consola; el teléfono del contacto mide ≥ 44 px.
  - Listo: una solicitud de la demo se ve como nueva (insignia y conteo), al abrirla deja de contar como nueva, se guarda o vincula al cliente y se convierte en cotización con prendas y cantidades precargadas.

- [x] **9.4b Recepción en el CRM: Inicio y Ajustes**
  - Objetivo: tarjeta "Solicitudes del catálogo" en Inicio (las 3 más recientes con nombre, prendas y antigüedad; visible si el catálogo está activo o hay solicitudes); Ajustes → "Catálogo público": activar/desactivar, link (sugerido desde el nombre de la tienda y editable con `validateSlug`), WhatsApp de la tienda, copiar link, compartir (hoja del celular o WhatsApp como respaldo) y abrir el catálogo.
  - Las nuevas se calculan desde `orders.list("inquiry")` (canal catálogo y sin `seenAt`), sin tocar la RPC de métricas de la base.
  - Archivos: `features/dashboard/*`, `features/settings/*` + tests.
  - Hecho: tarjeta "Solicitudes del catálogo" en Inicio (3 más recientes, "Ver las N" si hay más; sin solicitudes muestra una pista); Ajustes → "Catálogo público" con interruptor, link (sugerido al activar, validado con `validateSlug`), WhatsApp de la tienda, copiar, compartir (hoja del celular o WhatsApp) y abrir. `Input` ganó `hint`. Verificado: typecheck, lint, 400 tests, build y 18 e2e (3 en `catalog-request`); 390×844 sin desborde ni errores.
  - Decisión: activar el catálogo exige link; el WhatsApp es opcional. El link y los botones aparecen tras guardar (el link mostrado es el guardado, no el que se está escribiendo).
  - Listo: en Ajustes se activa el catálogo, se copia el link y este abre la pantalla pública; la tarjeta de Inicio refleja las solicitudes nuevas y deja de contarlas al abrirlas.

- [x] **9.5 Supabase: funciones públicas y límites (migración 0009)**
  - Objetivo: (las columnas ya vienen de 9.2 / 0008) RPC `mark_order_seen(order_id)` y `set_order_customer(order_id, customer_id)` (para `OrdersRepo.markSeen`/`setCustomer` de 9.4a); palabras reservadas del slug también en la base; límite por teléfono (~3/hora; el mock lo recibe en esta misma tarea); RPC `public_catalog(slug)` y `submit_catalog_request(...)` (`security definer`, `search_path=''`, `grant execute` a `anon`) con validación, límites y vinculación por teléfono.
  - Archivos: `supabase/migrations/0009_public_catalog.sql`, `supabase/tests/public_catalog.test.sql`, `src/data/supabase/types.ts`.
  - Listo: pgTAP: anónimo sigue sin leer tablas y solo esas 2 funciones responden; devuelve solo campos públicos; límites, tienda desactivada y tienda ajena; `db:test` en verde.
  - Hecho: `0009_public_catalog.sql` (listo para pegar en el SQL Editor, después de 0008): `public_catalog(slug)` y `submit_catalog_request(slug, request)` abiertas a `anon`; `mark_order_seen` y `set_order_customer` solo para la tienda; constraint de slugs reservados; límite 3/hora por teléfono y 60/hora por tienda (con candado para que envíos simultáneos no se lo salten); `place_order` acepta el canal `catalogo` para poder cotizar una solicitud; `updated_at` no cambia al marcar vista; `set_updated_at()` ya no es ejecutable por anon. Mock: mismos límites (`RateLimitError`, `CATALOG_LIMITS.perPhonePerHour/perStorePerHour`) y mensaje en la pantalla pública. `OrdersRepo.markSeen/setCustomer` de Supabase conectados a las RPC. `types.ts` con las 4 funciones; `schema.test.ts` compara con el dominio (slugs reservados, límites, unidades por presentación, grants a anon).
  - Verificado: typecheck, lint, 410 tests, build y 18 e2e. La migración 0001–0009 se aplicó en un PostgreSQL 16 desechable y `public_catalog.test.sql` (77 pruebas, con un reemplazo mínimo de pgTAP porque aquí no hay Docker ni la extensión) dio 77/77; 5 mutantes de la migración fueron detectados y 8 envíos simultáneos del mismo teléfono dejaron exactamente 3 pedidos. NO se corrió el `db:test` real ni se aplicó en la nube.
  - Decisiones: tope por tienda (60/h) además del de teléfono, porque cambiar de teléfono evita el primero. Prenda inactiva o de otra tienda → `not_found` (`variant`). Un `rate_limited` llega con `detail` `phone` o `store`.
  - Pendiente para 9.6/9.7: `publicCatalogRepo.ts` debe traducir `not_found` → `NotFoundError` y `rate_limited` → `RateLimitError`; en la nube, ejecutar 0008 y luego 0009 por separado (el editor avisa por el `drop trigger`: es esperado) y correr las consultas de verificación del final de 0009.

- [x] **9.6 Repo Supabase y pruebas**
  - Objetivo: `src/data/supabase/publicCatalogRepo.ts` (cliente sin sesión); ajustar la prueba de humo (hoy exige que anónimo no ejecute **ninguna** función → permitir exactamente estas dos); E2E del flujo público → cotización.
  - Listo: flujo completo contra Supabase local; `test:smoke` y `test:e2e` en verde.
  - Hecho: `publicCatalogRepo.ts` (solo las 2 funciones, sin tablas) + `publicCatalogMapper.ts` (valida la respuesta con el esquema del dominio y traduce `not_found` → `NotFoundError`, `rate_limited` → `RateLimitError`, teléfono inválido → `InvalidPhoneError`); `data/index.ts` ya no usa el stub. Prueba de humo: la regla "anónimo no ejecuta funciones" pasó a "SOLO `public_catalog` y `submit_catalog_request`" (responden `not_found` a un link inexistente; `dashboard_metrics`, `mark_order_seen`, `set_order_customer`, `create_order`, `transition_order` siguen en 401), y el link `/c/<slug>` no pide sesión. Nuevo flujo en el smoke local: prenda → activar link → solicitud de la clienta → aparece "Nuevo" en Pedidos → detalle con contacto → deja de ser nueva.
  - Verificado: typecheck, lint, 418 tests, build y 18 e2e. Contra tu Supabase en la nube (solo lectura, link inexistente) confirmé con curl las respuestas exactas que esperan el repo y el smoke (400 `not_found` en las 2 abiertas; 401 `permission denied` en las demás) y que la pantalla `/c/<slug-inexistente>` muestra "Catálogo no disponible" (smoke del navegador, 1 de las pruebas). NO se corrió el flujo completo contra Supabase local (aquí no hay Docker), así que el test nuevo "catálogo público: activar el link…" está sin ejecutar; las pruebas de humo con `request` de Playwright no pueden salir a la nube desde este contenedor.
  - Pendiente (9.7): correr `npm run test:smoke` con `SMOKE_URL` desde tu máquina y el flujo local con Docker; actualizar `docs/operacion.md`.

- [ ] **9.7 Producción** (la hace una persona; la documentación ya está hecha)
  - Objetivo: aplicar `0008` y `0009` en la nube, actualizar `docs/operacion.md`, compartir el link con la tienda piloto y medir spam real.
  - Hecho (documentación): `docs/supabase-nube.md` (filas de 0008/0009, ejecutarlas por separado, verificación) y `docs/operacion.md` (mapa, pruebas de humo, síntomas de soporte, checklist §9 y nueva sección §10 "Catálogo público" con las consultas para medir el spam). Las migraciones 0008 y 0009 ya se aplicaron en la nube y la verificación de permisos de `anon` dio solo `public_catalog` y `submit_catalog_request`. `vercel.json` no necesita cambios (las fotos salen de `*.supabase.co`, ya permitido).
  - Pendiente (persona):
    - [x] Merge a `main` y despliegue en Vercel.
    - [ ] `SMOKE_URL=<url> SMOKE_SUPABASE_URL=… SMOKE_SUPABASE_ANON_KEY=… npm run test:smoke` en verde.
    - [x] Prueba de punta a punta en el celular, en producción (checklist del §9 de `docs/operacion.md`): activar el catálogo, abrir el link sin sesión, enviar una solicitud, verla en Pedidos como "Nuevo", abrirla, escribir por WhatsApp y armar la cotización. Hecha por la persona: catálogo activado, link abierto en incógnito, cotización simulada y, con un número ya guardado en Clientes, la solicitud se vinculó al cliente existente. Todo bien.
    - [ ] (Opcional) flujo completo contra Supabase local con Docker: `npm run db:start && npm run db:reset && SMOKE_MAILPIT_URL=http://127.0.0.1:54324 npm run test:smoke`, y `npm run db:test` (pgTAP real de `public_catalog.test.sql`).
    - [ ] Compartir el link con la tienda piloto y revisar el spam a los 2–3 días con las consultas del §10.
  - Listo: link público funcionando con la tienda piloto.

---

## ETAPA 4 — Ventas por chat y seguimiento

Qué resuelve: hoy la tienda cotiza con texto, pierde de vista a quien preguntó por una talla agotada o dejó de comprar, y los apartados vencidos hay que cancelarlos uno por uno. Esta etapa agrega cuatro herramientas que aprovechan datos que **ya existen** (fotos, consultas, clientes, apartados), sin migraciones nuevas y sin servicios externos.

Decisiones acordadas (por defecto, ajustables al empezar cada tarea):
- **Sin migraciones ni dependencias nuevas** en toda la fase: todo se deriva de pedidos, clientes y variantes ya guardados. Lo que necesite persistir algo nuevo (por ejemplo "ya avisé a esta clienta") se anota en Pendientes y se decide después.
- **Todo termina en un mensaje de WhatsApp listo** (`wa.me` con texto), como la cotización: la persona revisa y envía; la app no manda nada sola.
- **Lógica pura con tests en `features/*/logic.ts`**; las reglas de fechas usan "hoy" del dispositivo, como el resto de la app.
- Una tarea por sesión, en este orden: 10.1 → 10.2 → 10.3 → 10.4 (las dos primeras dan más ventas; las otras dos ahorran tiempo).

### Fase 10 · Herramientas de venta y seguimiento

- [x] **10.1 Compartir la foto de la prenda por WhatsApp**
  - Objetivo: botón "Compartir" en el detalle de la prenda que abre la hoja de compartir del celular con la **foto + mensaje** (nombre, precio de venta y tallas/colores con stock). Si el navegador no puede compartir archivos, comparte solo el texto (`wa.me`) y avisa; sin foto, solo texto. Con la clienta ya elegida en el cotizador, el mensaje usa su nombre.
  - Lógica (`features/catalog/logic.ts`, con tests): `buildProductShareMessage(product, variants, settings)` (agrupa tallas por color, omite las agotadas, "Agotado" si no queda nada), `canShareFiles()` y la descarga de la foto como `File` (mismo origen o `*.supabase.co`, ya permitidos por la CSP).
  - Archivos: `features/catalog/pages/ProductDetailPage.tsx`, `features/catalog/logic.ts`, `lib/whatsapp.ts` si hace falta un helper, tests + un E2E con `navigator.share` simulado.
  - Listo: desde el detalle de una prenda con foto, "Compartir" entrega imagen y texto; sin foto o sin soporte de archivos cae al texto sin error; prueba manual en 390×844 y en un celular real (Android e iPhone si se puede).
  - Hecho: botón "Compartir prenda" (icono, 44 px) en el detalle. `lib/share.ts` (`shareProduct`, `loadPhotoFile`, entorno inyectable): la foto se **precarga** al abrir la pantalla (`useProductPhotoFile`) porque algunos navegadores exigen compartir justo después del toque; con foto y soporte comparte archivo + texto; si no hay soporte, la foto no cargó o falló, comparte solo el texto con el aviso "No se pudo adjuntar la foto…" (sin foto no avisa); sin hoja de compartir abre `wa.me` con el texto; cerrar la hoja no es un error. Mensaje en `lib/whatsapp.ts` (`buildProductShareMessage`: precio de venta, tallas en stock por color vía `inStockColors`, "agotada" si no queda nada; saluda por el primer nombre si hay clienta en el cotizador).
  - Verificado: typecheck, lint, 437 tests, build y 22 e2e (4 nuevos con `navigator.share` simulado; 2 mutantes detectados); 390×844 sin desborde ni errores. **Sin probar en un celular real** (la hoja de compartir con archivos solo se confirma ahí: Android e iPhone) ni con una foto de Supabase en producción.
  - Límites: WhatsApp no permite adjuntar imagen por `wa.me`, así que la foto solo viaja por la hoja de compartir (no se puede elegir el chat desde la app); la foto de la demo es SVG y muchos celulares no la comparten como archivo (caerá al texto); título de la prenda largo se corta con "…" en el encabezado.

- [x] **10.2 Lista de espera por talla agotada** (sin guardar "ya avisé": decisión de la persona; no requiere migración)
  - Objetivo: saber a quién avisar cuando vuelve una talla. Una línea de consulta/cotización abierta (`inquiry`/`quoted`) **espera** una variante mientras su cantidad es mayor que el stock actual. En el detalle de la prenda: sección "Esperando reposición" (por talla/color: "N personas"). Al **subir el stock desde la celda**, si a alguien que esperaba ya le alcanza, se abre sola la hoja "Volvió la 30 Negro", con un renglón por persona: "Avisar por WhatsApp" (abre el chat con "Hola Ana 👋 Volvió la talla L (Azul) de Camisa… 🎉 ¿Te la aparto?") y "Ya avisé" (la oculta de la hoja; única opción si no hay teléfono).
  - Sin dominio nuevo ni cambios en Supabase: `waitingByVariant(orders, customers, stockByVariant)` en `features/orders/logic.ts` agrupa por persona (cliente resuelto por id o teléfono; si no, teléfono del contacto; si no, el pedido), la más antigua primero, excluye pedidos que ya no son consulta/cotización. `buildBackInStockMessage` en `lib/whatsapp.ts`. `RestockNoticeSheet` y la sección en `ProductDetailPage.tsx`.
  - Hecho y verificado: tests unitarios de la lógica y del mensaje; E2E `restock-waitlist` (dos consultas sobre una talla agotada → "2 personas" → reponer → hoja con ambas → "Ya avisé" → desaparecen); con mutante (`>` por `>=`) fallan test y E2E.
  - Límites (a propósito): "Ya avisé" no se recuerda; si cierras la hoja sin avisar, al quedar con stock ya no aparecen en la sección. La persona que hoy sí tiene stock suficiente no se considera en espera. Si se quisiera recordar el aviso, haría falta guardar un campo por línea (migración).

- [x] **10.3 Seguimiento de clientas**
  - Objetivo: tarjeta "Seguimiento" en Inicio (y pantalla de lista con filtros) con dos grupos: **inactivas** (compraron antes y llevan ≥ 60 días sin comprar) y **preguntaron y no cerraron** (consulta/cotización sin movimiento hace ≥ 3 días). Cada fila: nombre, hace cuánto y botón "Escribir" con el mensaje listo ("Hola {nombre}, hace tiempo no te vemos por {tienda}…" / "¿Pudiste ver la cotización que te envié?").
  - Lógica (`features/customers/logic.ts`, con tests): `inactiveCustomers(customers, orders, now, days)`, `staleQuotes(orders, now, days)` (los días como constantes exportadas; configurables en Ajustes solo si la piloto lo pide) y los dos mensajes.
  - Archivos: `features/dashboard/*`, `features/customers/*`, `lib/whatsapp.ts`, tests + E2E con el seed (fechas fijas).
  - Listo: con los datos de demo aparecen clientas inactivas y cotizaciones paradas correctas; tocar "Escribir" abre WhatsApp con su mensaje; una clienta con compra reciente no aparece.
  - Hecho y verificado: `inactiveCustomers`/`staleQuotes` (+ constantes `INACTIVE_DAYS`=60, `STALE_QUOTE_DAYS`=3) en `features/customers/logic.ts`, `useFollowUp`, `FollowUpRow`, página `/seguimiento` (pestañas "Sin cerrar" e "Inactivas") y tarjeta "Seguimiento" en Inicio (conteos; solo aparece si hay alguien). Mensajes `buildInactiveMessage` y `buildQuoteFollowUpMessage`. Tests unitarios de reglas y bordes; E2E `follow-up` adelantando el reloj 70 días (el seed no se tocó: añadir pedidos viejos corre la numeración `#NNNN` y rompe ~18 tests). Con mutante (quitar el umbral de días) fallan tests unitarios. Móvil 390×844: sin desborde, objetivos ≥44 px, sin errores de consola.
  - Reglas: inactiva = última compra entregada hace ≥60 días y sin consulta/cotización/apartado abierto; sin cerrar = su movimiento más reciente en consulta/cotización tiene ≥3 días y no apartó ni compró después (una persona cuenta una vez; sin teléfono sale sin botón). No recuerda a quién ya se escribió (decisión de la persona; recordarlo requeriría migración). Sin cambios en Supabase.

- [x] **10.4 Liberar apartados vencidos de un toque**
  - Objetivo: en Pedidos → Apartado (y en la tarjeta "Por vencer" de Inicio), el botón "Liberar vencidos (N)": lista los apartados con fecha límite pasada, muestra cuánto stock se devuelve y, tras confirmar en una hoja, los cancela uno por uno con `ordersRepo.transition(id, "cancelled")` (el stock vuelve por la regla existente). Si alguno falla, sigue con los demás y muestra el resumen ("Liberados 4, 1 falló"). No toca apartados con abonos sin avisar: los que tienen `paidAmount > 0` se marcan y requieren confirmación aparte (hay dinero cobrado).
  - Lógica (`features/orders/logic.ts`, con tests): `expiredReservations(orders, now)`, `releasePlan(orders)` (stock por variante a devolver y los que tienen abonos).
  - Archivos: `features/orders/*`, `features/dashboard/*`, tests + E2E (apartado vencido → liberar → stock repuesto).
  - Listo: en la demo, el apartado vencido se libera, el stock sube y desaparece de "Por vencer"; los apartados con abono piden una segunda confirmación.
  - Hecho y verificado: `expiredReservations` y `releasePlan` (con tests: vence hoy aún vale, orden, no muta, stock agrupado, abonos), `useReleaseReservations` (cancela en secuencia, sigue si uno falla y devuelve `{released, failed}`), `ReleaseExpiredSheet` (casillas; los apartados con abono vienen sin marcar; si se marca alguno con abono, el botón pide una segunda confirmación en rojo) y `ReleaseExpiredButton` en Pedidos → Apartado y en "Apartados por vencer" de Inicio (solo si hay vencidos). E2E `release-expired` con el apartado vencido con abono del seed (stock repuesto: Blusa +4, Vestido +2; cerrar sin cancelar); con mutante (quitar la segunda confirmación) falla. Móvil 390×844: sin desborde, táctiles ≥44 px, sin errores de consola. Sin SQL: reutiliza `transition_order`.
  - Límites: el "falló" parcial no tiene test propio (el mock no falla con un apartado vencido válido); no se avisa a la clienta; un apartado sin fecha límite no cuenta como vencido.

- [x] **10.5 Cierre de la Fase 10**
  - Objetivo: documentación (`docs/operacion.md`: cómo usar cada herramienta y qué hacer si no llega el mensaje), repaso móvil de las cuatro pantallas a 390×844 (táctiles ≥ 44 px, sin desborde) y prueba en un celular real. Sin SQL.
  - Listo: `typecheck`, `lint`, `test`, `build` y `test:e2e` en verde; checklist de prueba manual anotado en el checklist de `docs/operacion.md`.
  - Hecho y verificado: `docs/operacion.md` §11 (cada herramienta, constantes de seguimiento, "si no llega el mensaje" y checklist de prueba en celular real); repaso móvil conjunto a 390×844 de detalle de prenda, hoja de aviso, Inicio, Seguimiento y hoja de liberar (sin desborde, táctiles ≥44 px, sin errores de consola); y el E2E `sales-flow` ya no depende de la hora (reloj del navegador fijo a mediodía).
  - Pendiente de la persona: la prueba en un celular real (Android y iPhone, foto real de Supabase) del §11; no se puede hacer desde aquí.

Fuera de alcance de esta fase (queda en Pendientes): notificaciones push de apartados por vencer (necesitan backend y permisos del navegador), "ya avisé" persistente, cambios y devoluciones, editar un apartado, reportes y roles.

---

## ETAPA 5 — Personal autorizado y panel de administración

Qué resuelve: hoy cualquier miembro de la tienda puede hacer todo (salvo administrar miembros) y no hay invitaciones, suspensión ni historial. Esta etapa da a la dueña el control: cada trabajador entra con **su propio correo y código**, solo si fue **invitado**, y ve solo lo que su rol permite. La seguridad real vive en Postgres (RLS + funciones), no en ocultar botones.

Decisiones acordadas con la persona (diagnóstico aprobado el 2026-12-11):
- **Alta de tiendas abierta:** quien entra con un correo nuevo puede crear **su propia** tienda (aislada). A una tienda ajena solo se entra con invitación.
- **Roles fijos** en esta versión: `owner` (dueña), `catalog_manager` (administra el catálogo), `seller` (vende). Sin permisos por casilla.
- **Ajustes generales y catálogo público:** solo `owner`.
- **Historial** registra también las fotos (subir, reemplazar, eliminar).
- **Siempre al menos una dueña activa** por tienda: nunca se elimina, suspende ni cambia de rol a la última `owner` (lo garantiza la base, no solo la app).
- Se reutiliza todo lo existente (`store_members`, `is_store_member`/`is_store_owner`, login con código, pantallas de catálogo). No se borra información. El catálogo público (`/c/:slug`) no cambia.
- Invitación sin correo automático: Supabase no envía invitaciones sin la clave de servidor (que nunca va en la app). La dueña registra el correo y avisa a la persona; al entrar con su código, la base verifica que **su correo confirmado** tenga invitación.
- Una persona = una tienda (como hoy): quien ya es miembro de otra tienda no puede aceptar una invitación.
- **Antes de cada migración en producción** se explica el SQL exacto a ejecutar y el respaldo previo; se aplica en la nube **antes** de desplegar el código que la usa.

Matriz de permisos (la aplica la base de datos):

| Acción | owner | catalog_manager | seller |
|---|:-:|:-:|:-:|
| Ver productos y disponibilidad | ✅ | ✅ | ✅ |
| Crear/editar productos, fotos, tallas, colores, precios, stock manual, publicar/ocultar, categorías, importar catálogo | ✅ | ✅ | ❌ |
| Clientes (ver, crear, editar, importar) | ✅ | ✅ | ✅ |
| Pedidos (cotizar, apartar, abonar, entregar, cancelar; el stock lo mueve la función del pedido) | ✅ | ✅ | ✅ |
| Inicio y métricas | ✅ | ✅ | ✅ |
| Ajustes de la tienda (incluye catálogo público) | ✅ | ❌ | ❌ |
| Usuarios y permisos · Historial | ✅ | ❌ | ❌ |

### Fase 11 · Personal autorizado, permisos e historial

- [x] **11.1 Roles, invitaciones y permisos en la base (migraciones 0010 y 0011)**
  - `0010`: valor `catalog_manager` en `member_role` (archivo aparte: un valor nuevo de enum no se puede usar en la misma transacción).
  - `0011`: `store_members` + `status` (`active`/`suspended`), `email`, `invited_by`, `updated_at` (los miembros actuales quedan activos, con su correo); tabla `store_invitations` (pendiente/aceptada/revocada; una pendiente por correo y tienda); `is_store_member`/`is_store_owner` exigen estado activo (una suspendida pierde todo en su siguiente petición); helper `can_manage_catalog`; productos, variantes, fotos e `import_catalog` solo para `owner`/`catalog_manager`; ajustes solo `owner`; sin escritura directa en `store_members` (solo funciones); una persona ve su propia membresía y la dueña ve a todas.
  - Funciones (`security definer`, `search_path = ''`, solo `authenticated`): `invite_member`, `revoke_invitation`, `set_member_role`, `suspend_member`, `reactivate_member`, `remove_member` (solo dueña; nunca sobre sí misma, sobre una dueña ni asignando `owner`), `accept_invitation` (toma el correo **confirmado** de `auth.users`, nunca del navegador) y `my_access` (activa, suspendida, invitada o sin tienda). Trigger que impide dejar una tienda sin dueña activa.
  - Pruebas: `supabase/tests/staff.test.sql` (matriz por rol, invitaciones, suspensión, última dueña, aislamiento entre tiendas, Storage) y ajuste de las suites existentes a la nueva matriz; validación en PostgreSQL 16 desechable con stub de `auth`/`storage`.
  - Listo: todas las suites pgTAP en verde en PG16; `typecheck`, `lint`, `test`, `build`, `test:e2e` en verde; `docs/supabase-nube.md` con el SQL exacto, el respaldo previo y la verificación.
  - Hecho: `0010_member_roles.sql`, `0011_staff_access.sql`, `supabase/tests/staff.test.sql` (91 pruebas), `supabase/rollback/0011_staff_access_down.sql` (reversión sin borrar datos), `types.ts` y `schema.test.ts` al día, `ActiveStore.role` acepta `catalog_manager`. Ajustes a pruebas existentes por cambio de reglas (no por fallos): `rls.test.sql` (la dueña ya no escribe `store_members` directo; la vendedora ya no crea productos, ni ajusta stock, ni edita ajustes; 69 → 72 pruebas) y fixtures de `storage`/`metrics` con rol explícito (el rol por defecto pasó de `owner` a `seller`).
  - Verificado (2026-12-11), en PostgreSQL 16 desechable con stub de `auth`/`storage` y shim de pgTAP: las 11 migraciones se aplican limpias; 8 suites en verde (363 pruebas: import 21, metrics 21, onboarding 17, public_catalog 77, rls 72, rpc 51, staff 91, storage 13); 8 mutaciones de la migración (sin estado en `is_store_member`, sin correo confirmado, actuar sobre otra dueña, sin trigger de última dueña, cualquier miembro crea productos, cambiar el propio acceso, escritura directa en `store_members`, cualquier miembro sube fotos) detectadas por las pruebas; con la reversión aplicada, las 7 suites anteriores a 11.1 pasan (269); aplicada sobre una base con datos creados como hoy (`create_store` + producto): datos intactos, la dueña queda activa con su correo y sigue editando catálogo y ajustes; las 6 consultas de verificación de `docs/supabase-nube.md` §1.1 dan lo esperado. App: `typecheck`, `lint`, `test` (470), `build` y `test:e2e` (27) en verde.
  - No verificado aquí: Supabase real (Auth real, Storage real, `supabase test db`), `db:test:concurrency` y `db:test:parity` (necesitan Docker). Pendiente de la persona: aplicar 0010 y 0011 en la nube según `docs/supabase-nube.md` §1.1.
  - Límites: la app todavía no usa invitaciones ni muestra roles (11.3–11.5); hasta entonces no se puede invitar desde la app (las funciones exigen sesión de dueña; el SQL Editor no la tiene) y un cambio de rol solo se hace con el `update` de `docs/supabase-nube.md` §1.1. Borrar en Auth la cuenta de la última dueña queda bloqueado a propósito.
- [x] **11.2 Historial de actividad (migración 0012)**: tabla `activity_log` (tienda, quién, correo, acción, entidad, antes/después, fecha), solo lectura para la dueña y sin escritura desde el cliente; triggers en productos y variantes (alta, precio, stock manual, publicar/ocultar, foto subida/reemplazada/eliminada) y en las funciones de miembros (invitar, revocar, cambiar rol, suspender, reactivar, quitar). El stock que mueven los pedidos se marca "por pedido" (reemplazo de `app_private.apply_stock`) para no llenar el historial. pgTAP + PG16.
  - Hecho: `0012_activity_log.sql` (tabla + índices + RLS `activity_log_select_owner`; `app_private.log_activity` toma actor de `auth.uid()` y correo de `auth.users`; triggers `AFTER` en `products`, `variants`, `settings`, `store_members` y `store_invitations`; acciones `product.*`, `variant.*`, `catalog.enabled/disabled/link_changed/imported`, `settings.updated`, `member.*`, `invitation.*`). `apply_stock` igual a 0003 más la marca "por pedido". `import_catalog` pasa a `security definer` para anotar **una** entrada por archivo (mantiene `can_manage_catalog`, fuerza `store_id` y la llave compuesta impide tocar otra tienda). Cambios desde el SQL Editor quedan sin actor; si se borra una cuenta, sus entradas conservan el correo. `supabase/tests/activity.test.sql` (58 pruebas), `supabase/rollback/0012_activity_log_down.sql` (quita triggers y restaura funciones; conserva tabla y datos), `types.ts`/`schema.test.ts` con `activity_log`, `docs/supabase-nube.md` §1.2 (respaldo, SQL exacto, verificación). Ajustes a pruebas existentes: `rls.test.sql` cuenta 11 tablas con política; `import.test.sql` compara el error del CHECK por prefijo (bajo `definer` Postgres añade el detalle de la fila).
  - Verificado (2026-12-11), PostgreSQL 16 desechable con stub de `auth`/`storage`: 12 migraciones limpias; 9 suites en verde (421 pruebas: activity 58, import 21, metrics 21, onboarding 17, public_catalog 77, rls 72, rpc 51, staff 91, storage 13); 4 mutaciones detectadas (pedidos anotados como ajuste, todo el personal lee el historial, importación fila por fila, cliente con escritura); con la reversión aplicada pasan las suites anteriores a 11.2 (salvo el conteo de tablas, porque la tabla se conserva a propósito). `db:test:concurrency` (18 ok) y `db:test:parity` (6 zonas ok) ejecutados contra el mismo PG16 (con un `docker` sustituto que reenvía a `psql`), también cubren 0011. App: `typecheck`, `lint`, `test` (472), `build`, `test:e2e` (27) en verde.
  - No verificado aquí: Supabase real. Pendiente de la persona: aplicar 0012 en la nube según `docs/supabase-nube.md` §1.2 (después de 0010/0011).
  - Límites: no hay historial previo a 0012; las fotos se anotan al guardar la prenda (cambio de `photo_url`), no al subir el archivo a Storage (un archivo subido y nunca guardado no se anota). La app todavía no muestra el historial (11.5).
- [x] **11.3 Contrato y acceso en la app**: `MembersRepo`/`ActivityRepo` (mock y Supabase), `usePermissions()`, rol activo en `ActiveStore`, aceptar la invitación al entrar, pantallas "acceso suspendido" y "sin invitación"; modo demo como dueña con selector de rol solo de demo (para e2e).
  - Hecho: `domain/staff.ts` (roles, estados, `StaffMember`, `Invitation`, `Access`, `ActivityEntry`, filtros), `domain/permissions.ts` (`can(rol, permiso)`: `catalog.manage`, `settings.manage`, `staff.manage`, `activity.view`, `admin.view`) y `domain/activity.ts` (qué anota el historial ante cada cambio, misma especificación que los triggers de 0012), con tests. Contrato: `StaffRepo` (el plan decía `MembersRepo`; incluye invitaciones) y `ActivityRepo`, errores `PermissionError` y `StaffError(code)`. Mock (`data/mock/staffMemory.ts`): una cuenta de demo por rol, personal e historial persistidos aparte (`crm-tienda:demo-staff:v1`), cada método del mock exige el permiso de la matriz (igual que RLS) y anota el historial; los pedidos no anotan stock; importar anota una entrada; "Reiniciar demo" reinicia también el personal. Supabase: `staffRepo.ts` (RPC de 0011, `my_access`, lectura de `store_members`/`store_invitations`/`activity_log`) y `staffErrors.ts`; `getActiveStoreId` solo toma membresías activas. App: `useAccess`, `usePermissions`, `useDemoRole` y hooks del personal/historial (`features/staff/hooks.ts`); `AuthGate` usa el acceso en ambos modos (invitada → acepta sola; suspendida → pantalla "Acceso suspendido"; sin tienda → `/bienvenida` con aviso para quien fue invitada); selector "Demo: rol" en el header (solo mock).
  - Verificado (2026-12-11): `typecheck`, `lint`, `test` (512: +permisos, +historial de dominio, +mock del personal 20, +errores, +mapeo), `build`, `test:e2e` (28, nuevo `roles.spec.ts`; `mobile-review` ahora busca el texto visible porque el selector de rol contiene "Administra catálogo").
  - No verificado aquí: los repos de Supabase contra un PostgREST real (en particular el filtro por grupos `action.like.<grupo>.*` del historial); la base sí está probada en PG16 (11.1/11.2).
  - Límites: la UI todavía muestra botones de edición a la vendedora (fallan con "No tienes permiso"); las guardas y botones por rol son 11.4.
- [x] **11.4 Panel `/admin`**: resumen (activas, ocultas, sin foto, agotadas, por categoría), categorías con renombrar en bloque, guardas de ruta y botones según rol; reutiliza las pantallas de catálogo existentes.
  - Hecho: `/admin` (owner y catalog_manager): conteos del catálogo (publicadas, ocultas, sin foto, agotadas, stock bajo, total) que llevan a `/catalogo?estado=…`, accesos a nueva prenda, categorías e importar CSV; ventas reutilizando `useDashboard` y `KpiCard`; estado y link del catálogo público solo para la dueña. `/admin/categorias`: categorías (prendas, publicadas, unidades) con **renombrar en bloque** (`products.renameCategory` en el contrato, mock y Supabase: un `update`; con aviso si se junta con otra), y resumen de tallas y colores. En las pantallas de siempre (sin duplicar): Catálogo con filtro "Estado" (publicadas, ocultas, sin foto, agotadas, stock bajo; en la URL) e importar CSV; Detalle de prenda con interruptor "Publicada en el catálogo" y matriz de stock de solo lectura para quien no administra; Clientes con importar CSV (todo el personal; antes solo en Ajustes, que ahora es solo de la dueña); Inicio muestra el engrane de Ajustes solo a la dueña y el acceso a Administración a dueña y catálogo. Guardas de ruta (`RequirePermission`): `/ajustes` (dueña), `/catalogo/nuevo`, `/catalogo/:id/editar` y `/admin/categorias` (catálogo), `/admin` (panel); sin permiso se ve "No tienes permiso para ver esto".
  - Verificado (2026-12-11): `typecheck`, `lint`, `test` (526; +lógica del panel 8, +filtro de estado 4, +renombrar en el mock 2), `build`, `test:e2e` (34: `roles.spec.ts` con vendedora, administradora de catálogo y dueña —ocultar/publicar y renombrar—; `mobile-review` suma Administración y Categorías a 390×844 sin scroll horizontal, áreas táctiles ≥ 44 px ni errores de consola). Capturas revisadas a 390×844.
  - No verificado aquí: `renameCategory` contra Supabase real (la política `products_update_catalog` y el trigger de 0012 ya están probados en PG16).
  - Límites: en Supabase una vendedora que llamara a `renameCategory` no recibe error sino 0 cambios (RLS filtra; la app no le muestra la opción). "Reiniciar demo" sigue en Ajustes (solo dueña en la demo).
- [x] **11.5 Usuarios y permisos + Historial (pantallas)**: invitar, cambiar rol, suspender, reactivar, quitar; lista de invitaciones; historial con filtros.
  - Hecho: `/admin/usuarios` (solo dueña): personas con rol y estado (dueñas primero, "(tú)"), hoja por persona para cambiar rol (con descripción de cada rol), suspender, reactivar y quitar (con confirmación); a sí misma y a otras dueñas no se les ofrece nada. Invitar: correo + rol → "Invitación registrada" con mensaje de instrucciones para WhatsApp o copiar (la app no envía correos: `buildInviteMessage`). Invitaciones pendientes con compartir de nuevo y revocar. Errores de la base con su texto (`StaffError`: "Ese correo ya es parte de la tienda"…). `/admin/historial` (solo dueña): filtros Todo/Catálogo/Ajustes/Personal, agrupado por día (Hoy, Ayer, fecha), quién (correo, "Tú" o "Sistema") y hora, "Ver más" por páginas de 30; textos de `describeActivity` para todas las acciones de 0012. `/admin` suma "Personal" (activas) y "Actividad reciente" (5) para la dueña.
  - Verificado (2026-12-11): `typecheck`, `lint`, `test` (535; +`staff/logic` 9), `build`, `test:e2e` (41: nuevo `staff.spec.ts` —invitar, compartir, revocar, correo repetido, no tocarse a sí misma, suspender → pantalla "Acceso suspendido" → reactivar, cambiar rol, historial de un ajuste de stock hecho por la administradora de catálogo, filtro Personal—; `mobile-review` suma Usuarios e Historial). Capturas revisadas a 390×844.
  - No verificado aquí: estas pantallas contra Supabase real (las funciones y RLS que usan están probadas en PG16).
- [x] **11.6 Cierre**: e2e por rol, repaso móvil 390×844, `docs/operacion.md` (cómo invitar, qué hacer si alguien no puede entrar) y checklist de prueba en la nube.
  - Hecho: e2e por rol (`roles.spec.ts`, `staff.spec.ts`) y repaso móvil de todas las pantallas nuevas, incluida "Acceso suspendido" (`mobile-review.spec.ts`); pruebas de humo de producción ampliadas (sin sesión no se leen `store_members`, `store_invitations` ni `activity_log`, y las funciones del personal e `import_catalog` piden sesión); `docs/operacion.md` §12 (roles, invitar, suspender, historial, demo, problemas frecuentes, prueba manual con tres cuentas) y §8 al día; `docs/supabase-nube.md` §1.3 (orden: respaldo → 0010 → 0011 → 0012 → desplegar → humo → prueba manual; cómo volver atrás); estructura de carpetas en `CLAUDE.md`.
  - Verificado (2026-12-11). **Seguridad/permisos (base, PostgreSQL 16 desechable con stub de `auth`/`storage`):** 12 migraciones limpias; 9 suites pgTAP en verde (421 pruebas); `concurrency.sh` y `metrics-parity.sh` en verde; en el esquema final `anon` solo ejecuta `public_catalog` y `submit_catalog_request`, ninguna tabla de `public` sin RLS, `authenticated` no ejecuta nada de `app_private` y toda función `security definer` fija `search_path`. **Funcionamiento:** `typecheck`, `lint`, `test` (535), `build` (también en modo Supabase con URL/clave de relleno). **Responsive:** `test:e2e` (42) a 390×844 sin scroll horizontal, áreas táctiles ≥ 44 px, campos con etiqueta, foco visible y sin errores de consola; capturas revisadas.
  - No verificado aquí (requiere la nube o la persona): nada se aplicó en Supabase de producción ni se desplegó (por indicación). Falta: aplicar 0010–0012 según `docs/supabase-nube.md` §1.1–§1.3, `npm run test:smoke` contra producción y la prueba manual con tres cuentas de `docs/operacion.md` §12 (correo real con código, celular real).

---

## Pendientes / ideas (fuera de alcance actual)
- Etapa 5: invitar no envía correo (necesitaría una función de servidor con la clave `service_role`, que nunca va en la app); hoy se comparte el mensaje por WhatsApp. Valorar una Edge Function de Supabase que envíe el correo.
- Etapa 5: en Supabase, `renameCategory` hecho por alguien sin permiso devuelve 0 cambios en vez de error (RLS filtra); la app no ofrece la opción, pero podría ser una RPC que diga `forbidden`.
- Etapa 5: el historial anota la foto al guardar la prenda; un archivo subido a Storage y nunca guardado no queda anotado (ni se borra solo).
- Etapa 5: "Reiniciar demo" está en Ajustes (solo dueña en la demo); está bien para la demo, revisar si se mueve.
- Catálogo público: al abrir `/c/<slug>` el navegador ofrece instalar la app del CRM (el manifest es de toda la app); decidir si el catálogo debe excluirse o tener su propio manifest.
- Modo Supabase: la sección "Reiniciar demo" de Ajustes sigue visible (falla con aviso); ocultarla cuando se retoque esa pantalla.
- Más monedas en Ajustes (hoy solo NIO y USD; añadir en `CURRENCY_OPTIONS`).
- UX (hallazgos 7.2): cotizar y enviar a un cliente existente con 2 prendas toma exactamente 8 toques (meta ≤ 8, sin margen). Idea: tras elegir una prenda, mantener abierto el buscador o ofrecer "Agregar otra" para ahorrar un toque.
- UX (hallazgos 7.2): `Escape` en escritorio cierra a la vez las hojas anidadas (ej. talla sobre consulta); cerrar solo la de arriba.
- E2E: el test de foco solo verifica el primer `Tab` de cada pantalla; ampliar a recorridos completos si hace falta.
- Íconos y nombre de la PWA son fijos del despliegue (monograma "CT" provisional en `public/icons/`; reemplazar los PNG y `icon.svg` por el logo real). Con varias tiendas (Etapa 2) un ícono por tienda exigiría un manifest dinámico.
- Catálogo público compartible por link → ahora es la Etapa 3 (Fase 9).
- Varios usuarios por tienda con roles (dueña / vendedora).
- Recordatorios automáticos (WhatsApp Business API).
- Fase 10: "ya avisé" persistente en la lista de espera y en el seguimiento (columna nueva en pedidos o tabla de avisos); notificaciones push de apartados por vencer; días de inactividad/cotización parada configurables en Ajustes.
- Catálogo público: aviso a la tienda cuando llega una solicitud nueva sin abrir la app (hoy solo se ve al abrirla).
- Reportes semanales/mensuales y exportación.


---

## Backlog de mejoras (post-demo, por priorizar tras 7.4)

> Ideas surgidas al cerrar la Etapa 1. **Nada de esto es tarea activa**: se decide el orden con los hallazgos de 7.4. Orden recomendado: 7.4 → Etapa 2 completa → bloque "Alto valor" en el orden indicado. Marcas: ✔ = ya hay base en el código; ⚠ = depende de la Etapa 2 (Supabase).

### A. Alto valor (primeras después de la Etapa 2)
1. **Sincronización entre dispositivos y respaldo** ⚠ — hoy los datos viven en `localStorage` de un solo celular. Es el objetivo de 8.1–8.9.
2. **Fotos reales de las prendas** ⚠ — subir desde la cámara (Storage, compresión WebP ≤ 1200 px; ver 8.4) y varias fotos por prenda.
3. **Enviar la foto de la prenda por WhatsApp** → Fase 10.1 — compartir imagen + precio + tallas con la hoja de compartir del celular (hoy la cotización es solo texto). Depende de 2.
4. **Lista de espera por talla agotada** → Fase 10.2 ✔ — las consultas sobre tallas sin stock ya se registran (5.4). Al reponer, avisar "N personas preguntaron por la L" y preparar el mensaje para cada una.
5. **Importación por CSV** ⚠ — ya es la tarea 8.8; decide la adopción en tiendas con catálogo grande.
6. **Notificaciones push de apartados por vencer** (la acción de liberar vencidos → Fase 10.4) ⚠ — hoy solo aparecen en Inicio. Añadir acción "liberar stock de los vencidos" de un toque.

### B. Ventas y pedidos
- **Cambios y devoluciones** (cambio de talla) con efecto correcto en stock; hoy `delivered` es final.
- **Repetir pedido** desde la ficha de la clienta ("volver a pedir lo último").
- **Editar un apartado** (agregar/quitar prendas) sin cancelar y rehacer.
- **Nota interna por pedido** y foto del comprobante de transferencia.
- **Envíos**: dirección, empresa, número de guía y estado "Enviado".
- **Descuentos automáticos** por cliente VIP o por cantidad, y cupones.
- **Ticket / PDF de la cotización** para imprimir o compartir.

### C. Catálogo e inventario
- **SKU y código de barras** (escaneo con la cámara para venta en tienda).
- **Costo y margen de ganancia** por prenda (hoy no se guarda el costo).
- **Historial de movimientos de stock** (quién, cuándo, por qué).
- **Ajuste de stock en lote** y **reposición sugerida** según ventas.
- **Colecciones / temporadas**.
- Catálogo público compartible por link → Etapa 3 (Fase 9).

### D. Clientes y seguimiento
- **Clientes inactivos** → Fase 10.3 ("sin comprar hace 60 días") con mensaje de reactivación listo.
- **Cumpleaños** y recordatorios de seguimiento ("preguntó hace 3 días y no cerró").
- **Más plantillas de WhatsApp**: agradecimiento, "llegó tu pedido", "volvió la talla L" (hoy: cotización y recordatorio de pago ✔).
- **Medidas y preferencias** además de la talla habitual; **saldo a favor**.

### E. Panel y reportes
- Ventas por día/semana/mes, ticket promedio y ganancia (requiere costos).
- **Embudo de conversión**: consultas que terminan en venta y tiempo de cierre.
- **Canal que más vende** y **prendas más vendidas** (el canal ya se guarda ✔).
- **Cierre de caja diario** por método de pago (los pagos ya guardan método ✔).
- **Exportar a CSV/PDF** y **meta de ventas** mensual.

### F. Equipo y operación ⚠
- **Roles** (dueña ve costos y reportes; vendedora solo vende) — ya en Pendientes.
- **Bitácora** de quién hizo cada cambio; **multi-tienda** (sucursales).

### G. Calidad técnica
- **Modo sin conexión con cola de sincronización** (vender sin señal y subir después) ⚠.
- **Modo oscuro** y tamaño de letra ajustable.
- **Monitoreo de errores** (Sentry, ver 8.9) y analítica de uso respetuosa con la privacidad.
- Más monedas; ampliar la prueba E2E de foco (ya en Pendientes).

### H. Integraciones (largo plazo, solo si las piden clientes)
- **WhatsApp Business API** para recordatorios automáticos (costo y aprobación) — ya en Pendientes.
- **Instagram / Facebook**: hoy solo se registra el canal; sus APIs de mensajes son limitadas.
- **Pagos con QR o pasarela local**, **Google Sheets** y **facturación electrónica** según normativa del país.
