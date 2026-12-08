# Operación y soporte (producción)

Guía de la tarea 8.9. Qué hay desplegado, cómo se despliega, cómo se comprueba y qué hacer cuando
algo falla. Complementa a `docs/supabase-nube.md` (pasos de Supabase con detalle).

## 1. Mapa del sistema

| Pieza | Para qué | Dónde se administra |
|---|---|---|
| **Vercel** | Sirve la app (SPA + PWA) y aplica las cabeceras de seguridad de `vercel.json` | vercel.com → proyecto |
| **Supabase** | Base de datos (Postgres + RLS), Auth (código de 6 dígitos por correo) y Storage (fotos) | supabase.com → proyecto |
| **Brevo** | SMTP propio: envía el correo con el código de acceso | brevo.com → SMTP & API |
| **GitHub** | Código; cada push a la rama de producción despliega en Vercel | repo `nestorch666/proyecto` |

No hay servidor propio: toda la lógica de negocio que mueve stock vive en funciones de Postgres
(`create_order`, `transition_order`, `add_payment`, `dashboard_metrics`, `import_*`).

URL de producción: la de Vercel (`https://<proyecto>.vercel.app`). Sin dominio propio por ahora.
Sentry: **no** instalado (decisión: se evalúa cuando haya tiendas operando).

## 2. Estado de la tarea 8.9

- **8.9a (hecha, en el repo):** esta guía, cabeceras de seguridad, pantalla de error global, aviso de
  versión nueva de la PWA, `.env.example` y pruebas de humo.
- **8.9b (pendiente, la hace una persona):** pegar las migraciones faltantes en la nube, cargar las
  variables en Vercel, correr las pruebas de humo contra la URL real, activar copias de seguridad y
  poner a una tienda piloto a usar la app (es la tarea 7.4). Sigue el §3 y marca el checklist del §9.

## 3. Despliegue paso a paso

### 3.1 Supabase (una vez)

1. Migraciones: pega en **SQL Editor**, una por una y en orden, las de `supabase/migrations/`
   (`0001` … `0007`; la tabla está en `docs/supabase-nube.md` §1). Cada una debe terminar con
   "Success. No rows returned". Si agregas una nueva en el futuro, pégala **antes** de desplegar
   el código que la usa.
2. Auth y correo: plantillas **Confirm sign up** y **Magic link** con `{{ .Token }}`, SMTP de Brevo y
   *Site URL* (docs/supabase-nube.md §2 y §4). *Redirect URLs*: la URL de producción y
   `http://localhost:5173`.
3. Storage: el bucket `product-photos` lo crea `0005_storage.sql`.

### 3.2 Vercel

**Settings → Environment Variables** (los valores son públicos; la seguridad real es la RLS):

| Variable | Production | Preview / Development |
|---|---|---|
| `VITE_DATA_SOURCE` | `supabase` | (sin definir = `mock`, demo con datos de prueba) |
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` (sin `/rest/v1/`) | — |
| `VITE_SUPABASE_ANON_KEY` | clave **anon / publishable** | — |

- `vercel.json` ya no fija `VITE_DATA_SOURCE`; si falta la variable la app arranca en demo (`mock`).
- Las variables se leen **al construir**: si las cambias, hay que **redesplegar** (Deployments → ⋯ →
  Redeploy).
- **Nunca** pongas la `service_role` en Vercel ni en el repo.

### 3.3 Cabeceras de seguridad (`vercel.json`)

Se aplican a todas las rutas: `Content-Security-Policy` (solo scripts propios; la app solo se conecta
a sí misma y a `https://*.supabase.co`, más `blob:`/`data:` porque la foto elegida se lee del navegador antes de subirla; sin iframes), `X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, `Permissions-Policy` y HSTS. Si algún día se agrega un servicio externo
(analítica, fuentes, otro dominio de Supabase), hay que añadir su host a `connect-src`/`img-src`
**en el mismo cambio**, o el navegador lo bloqueará (se verá en la consola como
"violates the following Content Security Policy directive").

## 4. Pruebas de humo

```bash
# Contra producción (solo lectura: no crea datos)
SMOKE_URL=https://<proyecto>.vercel.app \
SMOKE_SUPABASE_URL=https://<ref>.supabase.co \
SMOKE_SUPABASE_ANON_KEY=<anon> \
npm run test:smoke
```

Comprueban: la app abre en `/acceso` y protege las rutas (también con enlace directo), el manifest y
el service worker se sirven, las **cabeceras de seguridad** están puestas, y en Supabase **sin sesión
no se ve ningún dato ni se pueden ejecutar las funciones**.

El flujo completo (registro → tienda → cliente → prenda → apartado con abono → Inicio) solo corre
contra Supabase **local**, porque necesita leer el código del buzón de pruebas:

```bash
npm run db:start && npm run db:reset
SMOKE_MAILPIT_URL=http://127.0.0.1:54324 npm run test:smoke
```

En producción ese flujo se hace a mano (§9, "Prueba manual"), porque el código llega por correo.

## 5. Copias de seguridad

- Revisa en Supabase **Database → Backups** qué incluye tu plan. Las copias diarias automáticas son
  de los planes de pago; en el plan gratuito **no hay** y hay que exportar a mano.
- Exportación manual de la base (guárdala fuera de Supabase y fuera del repo):

  ```bash
  pg_dump "postgresql://postgres:<CONTRASEÑA>@db.<ref>.supabase.co:5432/postgres" \
    --no-owner --schema=public -f respaldo-$(date +%F).sql
  ```

  La cadena de conexión está en **Project Settings → Database**. La contraseña no se escribe en
  ningún archivo del repo.
- **Las fotos no entran en el respaldo de la base** (viven en Storage). Si importan, descárgalas desde
  Storage → `product-photos`.
- Frecuencia sugerida con una tienda piloto: una exportación antes de cada cambio de migración y una
  semanal.
- Restaurar: crea un proyecto nuevo, pega las migraciones y luego el respaldo
  (`psql … -f respaldo.sql`); cambia las variables de Vercel y redespliega. Prueba una restauración
  una vez **antes** de necesitarla.

## 6. Desplegar y volver atrás

- **Desplegar:** push a la rama de producción → Vercel construye y publica solo. Antes:
  `npm run typecheck && npm run lint && npm test && npm run build`.
- **Aviso de versión nueva:** las personas con la app abierta ven "Hay una versión nueva" y deciden
  cuándo actualizar (no se pierde una cotización a medias). Si una pantalla no carga por archivos
  viejos, la app muestra "Hay una versión nueva" con un botón **Recargar**.
- **Volver atrás el código:** Vercel → Deployments → el despliegue anterior → **Promote to
  Production** (instantáneo).
- **Las migraciones no se deshacen:** son hacia adelante. Si una falla, escribe una migración nueva
  que la corrija; no edites una ya aplicada.

## 7. Checklist de soporte

Primero pide: correo con el que entra, hora aproximada, captura de pantalla y modelo de celular.

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| No llega el código | Está en spam; límite diario de Brevo; correo mal escrito; SMTP mal configurado | Revisar spam y el correo exacto. En Brevo → Transactional → Logs ver si salió. En Supabase → Authentication → Logs ver el error. Esperar 60 s entre intentos |
| "Código incorrecto o vencido" | Venció (1 h) o se pidió otro después | Pedir un código nuevo y usar solo el último correo |
| Entra pero pide crear tienda otra vez | Entró con otro correo | Confirmar el correo; revisar `store_members` (§8) |
| Inicio vacío o con error en la nube | Falta `0006_metrics.sql` | Pegarla en SQL Editor |
| Importar CSV falla con error | Falta `0007_import.sql` | Pegarla en SQL Editor |
| "No hay stock suficiente" al apartar | Otro pedido tomó el stock | Es correcto: revisar el stock en Catálogo y reintentar |
| El stock no cuadra | Ajuste manual o pedido cancelado | Revisar el historial del pedido (Pedidos) y `variants.stock`; el stock solo cambia por pedidos o por ajuste en Catálogo |
| La foto no sube y dice "No se pudo guardar la prenda" | Una CSP que bloquea `blob:` en `connect-src` (pasó en el primer despliegue), o: pesa >1 MiB tras comprimir, formato no admitido, falta `0005` o sin red | Probar otra foto (jpeg/png/webp); revisar Storage → `product-photos` |
| Teléfono "ya existe" al importar o crear | El cliente ya está (mismo número) | Es correcto: abrir al existente |
| Pantalla "Algo salió mal" | Error inesperado | Recargar; si repite, abrir la consola del navegador y pedir la captura |
| Pantalla "Hay una versión nueva" | Se desplegó mientras estaba abierta | Tocar **Recargar** |
| El navegador bloquea algo (consola: Content Security Policy) | Se agregó un host nuevo sin actualizar `vercel.json` | §3.3 |
| La app abre pero no guarda nada | Falta red o Supabase caído | Revisar status.supabase.com; la app necesita conexión para guardar |

## 8. Operaciones comunes (SQL Editor)

```sql
-- ¿A qué tienda pertenece un correo?
select m.store_id, m.role, st.timezone
from auth.users u
join public.store_members m on m.user_id = u.id
join public.stores st on st.id = m.store_id
where u.email = 'correo@ejemplo.com';

-- Agregar a una vendedora a la tienda (ella ya debe haber iniciado sesión una vez)
insert into public.store_members (store_id, user_id, role)
select '<store_id>', id, 'seller' from auth.users where email = 'vendedora@ejemplo.com';

-- Quitar el acceso
delete from public.store_members
where store_id = '<store_id>'
  and user_id = (select id from auth.users where email = 'vendedora@ejemplo.com');

-- Zona horaria de la tienda (define "hoy" en el panel y los vencimientos)
update public.stores set timezone = 'America/Managua' where id = '<store_id>';
```

Rotar la clave anon: Project Settings → API → regenerar; actualizar `VITE_SUPABASE_ANON_KEY` en
Vercel y redesplegar. Borrar los datos de una persona: eliminar su cliente desde la app (los pedidos
quedan sin cliente) o `delete from public.customers where id = '<id>'`.

## 9. Checklist de salida a producción (8.9b)

- [ ] Migraciones `0001`–`0007` aplicadas en la nube (`select proname from pg_proc where proname in
      ('dashboard_metrics','import_catalog','import_customers','create_order')` devuelve las cuatro).
- [ ] Plantillas de correo con `{{ .Token }}`, SMTP de Brevo y *Site URL* correctos.
- [ ] Variables de Production cargadas en Vercel y redespliegue hecho.
- [ ] `npm run test:smoke` con `SMOKE_URL` en verde (incluye cabeceras).
- [ ] **Prueba manual en un celular real:** entrar con código, crear la tienda, subir una foto,
      cotizar, apartar con abono y enviar por WhatsApp, ver el Inicio, instalar la PWA.
- [ ] Una exportación `pg_dump` hecha y una restauración de prueba comprobada.
- [ ] Tienda piloto usando la app una semana; anotar incidencias abajo.

### Registro de incidencias

| Fecha | Qué pasó | Causa | Qué se hizo |
|---|---|---|---|
| | | | |
