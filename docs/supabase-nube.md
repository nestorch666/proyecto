# Conectar la app a tu proyecto de Supabase (nube)

Guía de la tarea 8.3. Solo hace falta hacerla una vez por proyecto.

## 1. Crear las tablas (SQL Editor)

En Supabase: **SQL Editor → New query**. Pega y ejecuta (**Run**) **uno por uno y en este orden**
el contenido de estos archivos (si ya corriste 0001–0004, solo falta el 5) de `supabase/migrations/`:

| # | Archivo | Qué hace |
|---|---|---|
| 1 | `0001_init.sql` | Tablas, tipos y triggers |
| 2 | `0002_rls.sql` | Seguridad: cada tienda solo ve lo suyo |
| 3 | `0003_rpc.sql` | Funciones atómicas (apartar, entregar, abonar, correlativo) |
| 4 | `0004_onboarding.sql` | `create_store`: alta de tienda en el primer ingreso |
| 5 | `0005_storage.sql` | Fotos de prendas: bucket público `product-photos` y permisos por tienda (8.4) |
| 6 | `0006_metrics.sql` | Métricas del Inicio: función `dashboard_metrics` en la zona horaria de la tienda (8.7) |
| 7 | `0007_import.sql` | Importación por CSV: funciones `import_catalog` e `import_customers` (todo o nada, 8.8) |

**No pegues** `supabase/seed.sql` (es solo para desarrollo local y está vacío) ni nada de
`supabase/tests/` (son pruebas para la base local). Cada archivo debe terminar con
"Success. No rows returned"; si uno falla, no sigas con el siguiente y avisa del error.

## 2. Correo con código de 6 dígitos

La app pide un **código**, no un enlace. Por defecto Supabase envía solo un enlace, así que
hay que añadir el código a las plantillas:

**Authentication → Emails (Email Templates)**, editar **dos** plantillas, **Confirm sign up**
(cuentas nuevas) y **Magic link** (cuentas existentes). En ambas, en *Message body*, pega el
contenido de `supabase/templates/magic_link.html` (y como asunto, "Tu código de acceso").
Lo importante es que aparezca `{{ .Token }}`.

Revisa también **Authentication → Providers → Email**: *Enable Email provider* activado.
*Confirm email* puede quedar activado (el código ya verifica el correo).

⚠ El correo integrado de Supabase es solo para pruebas: envía muy pocos correos por hora.
Antes de dar acceso a más personas conviene configurar un SMTP propio
(**Authentication → Emails → SMTP Settings**).

## 3. Variables de la app

**Project Settings → API**: copia *Project URL* y la clave **anon / publishable** (nunca la
`service_role`).

- Local: crea `.env.local` (no se commitea) con
  `VITE_DATA_SOURCE=supabase`, `VITE_SUPABASE_URL=…`, `VITE_SUPABASE_ANON_KEY=…` y corre `npm run dev`.
- Vercel: **Settings → Environment Variables** con las mismas tres. Ojo: la demo pública usa
  `mock`; para no romperla, define estas variables solo en un entorno/preview aparte hasta que
  las pantallas de datos estén conectadas (8.4–8.6).

## 4. Redirecciones

**Authentication → URL Configuration**: *Site URL* = la URL de la app
(p. ej. `https://crm-tienda-one.vercel.app`) y añade `http://localhost:5173` a *Redirect URLs*.
