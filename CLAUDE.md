# CLAUDE.md — CRM para tiendas de ropa (mobile-first)

> Léelo completo al inicio de cada sesión. Después lee `PLAN.md` y trabaja **solo** en la siguiente tarea sin marcar.

## 1. Producto en una línea
CRM de nicho para tiendas de ropa que venden por WhatsApp/Instagram: catálogo con variantes (talla × color), clientes, embudo de pedidos y apartados, cotizador que genera el mensaje de WhatsApp y un panel del día. **Todo debe poder hacerse con una mano, desde el celular, en segundos.**

## 2. Etapas
- **Etapa 1 — Demo interactiva:** todas las pantallas funcionando con datos de prueba en memoria (`VITE_DATA_SOURCE=mock`). Sin backend.
- **Etapa 2 — MVP:** se cambia la implementación de datos a Supabase (`VITE_DATA_SOURCE=supabase`) **sin reescribir pantallas**.

La regla que hace posible el cambio: **la UI nunca toca los datos directamente; solo a través de hooks que llaman a los repositorios** (ver §5).

## 3. Stack (no agregar dependencias sin justificarlo en el commit)
| Área | Elección |
|---|---|
| Build / dev | Vite + React 19 + TypeScript (`strict: true`) |
| Estilos | Tailwind CSS v4 (`@tailwindcss/vite`), sin librería de componentes |
| Iconos | `lucide-react` |
| Rutas | `react-router` v7 (modo librería, SPA) |
| Datos asíncronos | `@tanstack/react-query` v5 (caché, loading, invalidación) |
| Estado de UI local | `zustand` (solo borrador del cotizador y ajustes; nunca datos del servidor) |
| Validación / tipos | `zod` (esquemas = fuente de verdad de los tipos) |
| Lint + formato | Biome (`npm run lint`, `npm run format`) |
| Tests | Vitest (lógica pura) + Playwright (smoke test del flujo, Fase 7) |
| Backend (Etapa 2) | Supabase: Postgres + Auth + Storage + RLS, migraciones con Supabase CLI |
| Deploy | Vercel (SPA con rewrite a `index.html`) |
| Gestor de paquetes | npm |

Prohibido salvo acuerdo explícito: Next.js, Redux, librerías de UI pesadas (MUI, Ant), moment.js, drag-and-drop en el embudo (en móvil se usan botones de "mover a…").

## 4. Estructura de carpetas
```
src/
  main.tsx
  app/                  # router.tsx, providers.tsx, AppShell.tsx (bottom nav)
  components/ui/        # componentes genéricos sin lógica de negocio (Button, Input, BottomSheet, Chip, Badge, Money, EmptyState…)
  domain/               # tipos, esquemas zod y reglas de negocio PURAS (sin React, sin IO)
    schemas.ts          # Product, Variant, Customer, Order, OrderItem, Payment, StoreSettings
    money.ts            # aritmética en centavos y formato
    orderStatus.ts      # máquina de estados del pedido + efectos en stock
    pricing.ts          # subtotal, mayorista, delivery, descuento, total, saldo
  data/
    repositories.ts     # INTERFACES de repositorios (contrato único)
    index.ts            # getRepositories(): elige mock o supabase según VITE_DATA_SOURCE
    mock/               # seed.ts + implementación en memoria (latencia simulada 150 ms)
    supabase/           # (Etapa 2) misma interfaz contra Supabase
  features/
    catalog/  customers/  quote/  orders/  dashboard/  settings/
    auth/  staff/ (personal, permisos, historial)  admin/ (panel /admin)  publicCatalog/
      pages/            # pantallas (una por ruta)
      components/       # componentes del módulo
      hooks.ts          # hooks de React Query del módulo (useProducts, useUpdateStock…)
      logic.ts          # lógica pura del módulo (si aplica) + logic.test.ts
  lib/                  # whatsapp.ts, phone.ts, format.ts, ids.ts
supabase/               # (Etapa 2) migrations/, seed.sql
tests/e2e/              # Playwright
```
Reglas de importación:
- `components/ui` no importa de `features`, `data` ni `domain` (salvo tipos de `money`).
- `features/*/pages` y `components` **solo** obtienen datos vía `features/*/hooks.ts`.
- Solo `features/*/hooks.ts` importa `getRepositories()`. **Nadie importa `data/mock` directamente** (excepto `data/index.ts` y tests).
- `domain/` no importa nada de React ni de `data/`.

## 5. Capa de datos (contrato Etapa 1 → Etapa 2)
- Cada repositorio expone métodos `async` que devuelven objetos de dominio validados (`ProductsRepo`, `CustomersRepo`, `OrdersRepo`, `SettingsRepo`, `MetricsRepo`).
- Las operaciones que mueven stock (apartar, entregar, cancelar) son **un solo método del repositorio** (`ordersRepo.transition(orderId, to)`), para que en Etapa 2 sea una función RPC atómica en Postgres.
- Las mutaciones invalidan las query keys afectadas. Query keys centralizadas en `features/*/hooks.ts` como `['products', filtros]`, `['orders', status]`, etc.
- El mock es la "especificación ejecutable": si el mock y Supabase difieren en comportamiento, el mock define lo correcto.

## 6. Modelo de dominio (resumen)
- **Product**: id, name, category, photoUrl, price (centavos), wholesalePrice? (centavos), active, createdAt.
- **Variant**: id, productId, size, color, stock (entero ≥ 0), priceOverride?.
- **Customer**: id, name, phone (E.164, único por tienda), usualSize?, tags (`minorista` | `mayorista` | `frecuente` | `vip` | libres), notes?, createdAt.
- **Order**: id, number (correlativo legible, ej. `#0042`), customerId?, status, channel (`whatsapp` | `instagram` | `facebook` | `tienda`), items[], deliveryFee, discount, total, paidAmount, dueDate? (apartados), createdAt, updatedAt, statusChangedAt.
- **OrderItem**: variantId, snapshot (productName, size, color, unitPrice), qty.
- **Payment**: id, orderId, amount, method (`efectivo` | `transferencia` | `pago_movil` | `otro`), createdAt.
- **StoreSettings**: storeName, currency, locale, defaultDeliveryFee, whatsappTemplate, reservationDays.

### Estados del pedido (embudo)
`inquiry` (Preguntó) → `quoted` (Cotizado) → `reserved` (Apartado / pendiente de pago) → `delivered` (Entregado). Desde cualquiera no final: `cancelled` (Cancelado).
Reglas de stock:
- Pasar a `reserved` **descuenta** stock de cada variante (falla si no alcanza).
- `reserved` → `cancelled` **devuelve** el stock.
- `delivered` no vuelve a tocar stock si venía de `reserved`; si se entrega directo desde `quoted`/`inquiry`, descuenta en ese momento.
- "Venta cerrada" = pedido en `delivered`. "Dinero en apartados" = suma de `total` de pedidos `reserved`; "Por cobrar" = `total − paidAmount` de esos pedidos.
- "Tallas más consultadas" = conteo de tallas en items de pedidos creados en el período (cualquier estado, incluido `inquiry`).

## 7. Convenciones de código
- **Idioma:** código (identificadores, archivos) en inglés; **todo texto visible en español** neutro y breve. Etiquetas de estados y glosario viven en `domain/labels.ts`.
- **Dinero:** siempre enteros en centavos (`number`). Nunca `float` para montos. Formatear solo en la UI con `formatMoney(cents, settings)` (`Intl.NumberFormat`).
- **Fechas:** ISO string en dominio; formato con `Intl.DateTimeFormat('es')`. "Hoy" se calcula con la zona horaria del dispositivo (Etapa 2: de la tienda).
- **Teléfonos:** normalizar a E.164 con `lib/phone.ts` al guardar; links con `https://wa.me/<digitos>?text=<encodeURIComponent>`.
- **IDs:** `crypto.randomUUID()`.
- Componentes: funciones con nombre, `PascalCase.tsx`; hooks `useX`; un componente por archivo salvo subcomponentes privados pequeños.
- Sin `any`. Sin `// @ts-ignore`. Tipos derivados de zod (`z.infer`).
- Lógica de negocio nunca dentro de componentes: va en `domain/` o `features/*/logic.ts` con test.

## 8. Reglas de UX mobile-first (no negociables)
- Diseñar para 360–430 px de ancho primero; en escritorio la app se centra a `max-w-md`.
- Navegación inferior fija: **Inicio · Catálogo · [＋ Cotizar] · Pedidos · Clientes**. Ajustes desde el header de Inicio.
- Áreas táctiles ≥ 44 px. Acción principal abajo, al alcance del pulgar (botón sticky).
- Formularios y selecciones en **BottomSheet**, no en modales centrados ni páginas nuevas cuando se pueda evitar.
- Inputs numéricos con `inputMode="numeric"`/`"decimal"`; teléfono con `inputMode="tel"`.
- Búsqueda siempre visible arriba en listas; resultados instantáneos (filtrado local o debounce 200 ms).
- Mostrar solo tallas/colores con stock por defecto al cotizar; las agotadas se ven tachadas.
- Cada lista tiene estado vacío útil (con botón de acción) y skeleton de carga.
- Meta del producto: **cotizar y enviar por WhatsApp en ≤ 30 s / ≤ 8 toques** para un cliente existente y 2 prendas.
- Respetar `safe-area-inset-bottom`. Contraste AA.

## 9. Flujo de trabajo por sesión (Claude Code)
1. Leer este archivo y `PLAN.md`. Tomar la **primera tarea `[ ]`**. No adelantar tareas futuras.
2. Leer solo los archivos que la tarea indica (no abrir `data/mock/seed.ts` completo; usar `grep`).
3. Implementar. Si aparece algo fuera de alcance, anotarlo en la sección "Pendientes / ideas" de `PLAN.md`, no hacerlo.
4. Verificar: `npm run typecheck && npm run lint && npm test && npm run build` deben pasar. Revisar el criterio de "Listo" de la tarea (incluida la prueba manual en viewport 390×844).
5. Marcar la tarea `[x]` en `PLAN.md` y hacer commit: `feat(<modulo>): <id> <descripción>` (ej. `feat(catalog): 2.1 lista con búsqueda y filtros`).
6. Si una tarea no cabe en la sesión, dividirla en `PLAN.md` (2.1a, 2.1b) antes de seguir.

## 10. Comandos
```
npm run dev         # servidor de desarrollo
npm run build       # build de producción
npm run preview     # sirve el build
npm run typecheck   # tsc --noEmit
npm run lint        # biome check
npm run format      # biome format --write
npm test            # vitest run
npm run test:e2e    # playwright (desde Fase 7)
npm run db:start    # Supabase local (Docker) · db:stop · db:reset (aplica migrations + seed) · db:types · db:test (pgTAP: RLS y RPC) · db:test:concurrency
```

## 11. Variables de entorno
- `VITE_DATA_SOURCE` = `mock` | `supabase` (por defecto `mock`).
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (Etapa 2). Nunca commitear `.env.local`; mantener `.env.example` actualizado.
