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
(`create_order`, `transition_order`, `add_payment`, `dashboard_metrics`, `import_*`). El catálogo
público (`/c/<link>`) lo usa gente **sin sesión** y solo puede ejecutar dos funciones:
`public_catalog` y `submit_catalog_request` (§10).

URL de producción: la de Vercel (`https://<proyecto>.vercel.app`). Sin dominio propio por ahora.
Sentry: **no** instalado (decisión: se evalúa cuando haya tiendas operando).

## 2. Estado de la tarea 8.9

- **8.9a (hecha, en el repo):** esta guía, cabeceras de seguridad, pantalla de error global, aviso de
  versión nueva de la PWA, `.env.example` y pruebas de humo.
- **8.9b (pendiente, la hace una persona):** pegar las migraciones faltantes en la nube, cargar las
  variables en Vercel, correr las pruebas de humo contra la URL real, activar copias de seguridad y
  poner a una tienda piloto a usar la app (es la tarea 7.4). Sigue el §3 y marca el checklist del §9.
- **9.7 (catálogo público; documentación hecha, el resto lo hace una persona):** migraciones `0008`
  y `0009`, prueba de punta a punta en un celular, compartir el link con la tienda piloto y medir el
  spam. Ver §10 y los puntos del §9.

## 3. Despliegue paso a paso

### 3.1 Supabase (una vez)

1. Migraciones: pega en **SQL Editor**, una por una y en orden, las de `supabase/migrations/`
   (`0001` … `0009`; la tabla está en `docs/supabase-nube.md` §1). Cada una debe terminar con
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
no se ve ningún dato** y **solo se pueden ejecutar `public_catalog` y `submit_catalog_request`**
(el resto de las funciones responde 401). Además, un link público inexistente (`/c/…`) muestra
"Catálogo no disponible" en vez de pedir sesión.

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
| El link del catálogo dice "Catálogo no disponible" | Catálogo apagado, link mal escrito o cambiado en Ajustes | Ajustes → Catálogo público: activarlo, guardar y copiar el link de nuevo (§10) |
| La clienta ve "Ya enviaste varias solicitudes" | Límite: 3 por hora por teléfono (60 por hora en toda la tienda) | Esperar una hora o escribirle por WhatsApp; es el anti-spam (§10) |
| Las solicitudes no aparecen en Pedidos | Faltan `0008`/`0009`, o el catálogo se envió a otra tienda (link distinto) | Verificación del §10 y revisar el link guardado en Ajustes |
| El catálogo público no carga y la consola dice `rpc/public_catalog` 404 | Falta `0009_public_catalog.sql` | Pegarla en SQL Editor (después de 0008) |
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

-- Desde 0011 (Etapa 5) el personal se administra en la app: Administración → Usuarios y
-- permisos (§12). Desde aquí solo hace falta para emergencias:

-- Cambiar el rol de alguien (catalog_manager | seller)
update public.store_members set role = 'catalog_manager' where email = 'persona@ejemplo.com';

-- Suspender / reactivar sin borrar
update public.store_members set status = 'suspended' where email = 'persona@ejemplo.com';
update public.store_members set status = 'active' where email = 'persona@ejemplo.com';

-- La base no deja quitar, suspender ni cambiar de rol a la última dueña activa
-- (error "last_owner"): primero hay que tener otra dueña activa.

-- Zona horaria de la tienda (define "hoy" en el panel y los vencimientos)
update public.stores set timezone = 'America/Managua' where id = '<store_id>';
```

Rotar la clave anon: Project Settings → API → regenerar; actualizar `VITE_SUPABASE_ANON_KEY` en
Vercel y redesplegar. Borrar los datos de una persona: eliminar su cliente desde la app (los pedidos
quedan sin cliente) o `delete from public.customers where id = '<id>'`.

## 9. Checklist de salida a producción (8.9b)

- [ ] Migraciones `0001`–`0009` aplicadas en la nube (`select proname from pg_proc where proname in
      ('dashboard_metrics','import_catalog','import_customers','create_order','public_catalog',
      'submit_catalog_request','mark_order_seen','set_order_customer')` devuelve las ocho).
- [ ] Plantillas de correo con `{{ .Token }}`, SMTP de Brevo y *Site URL* correctos.
- [ ] Variables de Production cargadas en Vercel y redespliegue hecho.
- [ ] `npm run test:smoke` con `SMOKE_URL` en verde (incluye cabeceras).
- [ ] **Prueba manual en un celular real:** entrar con código, crear la tienda, subir una foto,
      cotizar, apartar con abono y enviar por WhatsApp, ver el Inicio, instalar la PWA.
- [ ] **Catálogo público (9.7):** verificación de permisos del §10 (solo 2 funciones para `anon`) y
      `npm run test:smoke` con `SMOKE_URL` en verde (incluye el link público).
- [ ] **Prueba del catálogo en un celular real, en producción:** Ajustes → activar el catálogo y
      guardar; copiar el link y abrirlo (idealmente en una pestaña privada, sin sesión); ver que
      cargan las fotos y los precios; pedir una prenda (probar una docena); verificar que llega a
      Pedidos con "Nuevo", que se ve el contacto, que "Escribir por WhatsApp" abre el chat y que
      "Armar cotización" precarga las prendas.
- [ ] **Catálogo con la tienda piloto:** link compartido; revisar el spam (§10) a los 2–3 días.
- [ ] Una exportación `pg_dump` hecha y una restauración de prueba comprobada.
- [ ] Tienda piloto usando la app una semana; anotar incidencias abajo.

### Registro de incidencias

| Fecha | Qué pasó | Causa | Qué se hizo |
|---|---|---|---|
| | | | |

## 10. Catálogo público (Etapa 3)

La tienda activa su link en **Ajustes → Catálogo público** (interruptor, link, WhatsApp). La clienta
abre `https://<proyecto>.vercel.app/c/<link>`, elige prendas y presentación (unidad, tercio, media
docena, docena) y deja nombre y teléfono. La solicitud llega a **Pedidos → Preguntó** con la
insignia "Nuevo" y el canal Catálogo; la tienda la abre, escribe por WhatsApp, la guarda o vincula
como cliente y arma la cotización. No aparta stock.

**Qué ve el público:** solo prendas activas con precio de venta y "Disponible/Agotado". Nunca el
stock exacto, el precio mayorista, clientes ni pedidos. El rol sin sesión (`anon`) no puede leer
ninguna tabla.

**Anti-spam:** campo trampa oculto (si se llena, se responde "OK" y no se guarda nada), máximo
3 solicitudes por hora por teléfono y 60 por hora por tienda, 10 líneas y 240 prendas por
solicitud, y 20 presentaciones por línea.

**Verificación después de aplicar `0008` y `0009`** (SQL Editor):

```sql
-- Debe devolver EXACTAMENTE: public_catalog, submit_catalog_request
select routine_name from information_schema.routine_privileges
where grantee = 'anon' and routine_schema = 'public' and privilege_type = 'EXECUTE'
order by 1;

-- Con el catálogo activo (cambia 'tu-link'): devuelve la tienda y sus prendas
select public.public_catalog('tu-link');
```

**Medir el spam real** (revisar a los 2–3 días de compartir el link y luego cada semana):

```sql
-- Solicitudes del catálogo por día (últimos 14 días)
select created_at::date as dia, count(*) as solicitudes,
       count(distinct contact_phone) as telefonos
from public.orders
where channel = 'catalogo' and created_at > now() - interval '14 days'
group by 1 order by 1 desc;

-- Teléfonos que más insisten (posible abuso)
select contact_phone, count(*) as solicitudes, min(created_at) as primera, max(created_at) as ultima
from public.orders
where channel = 'catalogo' and created_at > now() - interval '7 days'
group by 1 having count(*) >= 3 order by 2 desc;

-- Solicitudes que la tienda nunca abrió (tal vez ruido) con su total
select number, contact_name, contact_phone, total, created_at
from public.orders
where channel = 'catalogo' and seen_at is null and created_at < now() - interval '2 days'
order by created_at;
```

Señales de abuso: muchos teléfonos distintos con nombres sin sentido a la misma hora, o solicitudes
de 240 prendas que nadie reconoce. Si pasa: apagar el catálogo en Ajustes (el link deja de
funcionar al instante), o cambiar el link a uno nuevo; para limpiar, borra las solicitudes falsas
(`delete from public.orders where channel = 'catalogo' and id in (...)`; sus prendas se borran en
cascada). Los límites (3/hora y 60/hora) están en `0009_public_catalog.sql`: para cambiarlos, una
migración nueva que reemplace la función `submit_catalog_request`.

**Cambiar el link:** el link anterior deja de funcionar (no hay redirección). Avísale a quien lo
tenga.

**Cabeceras de seguridad:** no hace falta tocar `vercel.json` para el catálogo: las fotos salen de
`https://*.supabase.co` (ya permitido en `img-src`) y WhatsApp se abre como navegación, no como
recurso de la página.

## 11. Herramientas de venta y seguimiento (Fase 10)

La Fase 10 **no tiene SQL**: no hay migraciones nuevas ni cambios en la nube. Desplegarla es hacer
el merge a `main` y esperar el despliegue de Vercel. Todo se calcula con pedidos, clientes y
variantes que ya existen, y todo termina en un mensaje de WhatsApp **que la persona revisa y envía**:
la app no manda nada sola.

**Compartir una prenda (10.1).** En el detalle de la prenda, el botón *Compartir prenda* abre la
hoja de compartir del celular con la foto y un mensaje (nombre, precio de venta, tallas y colores con
stock; nunca el precio mayorista). Con una clienta elegida en el cotizador, el mensaje lleva su
nombre. WhatsApp **no recibe fotos por el enlace `wa.me`**, así que si el navegador no puede
compartir archivos se comparte solo el texto y la app lo avisa.

**Lista de espera (10.2).** Una consulta o cotización abierta *espera* una talla mientras su
cantidad sea mayor que el stock. En el detalle de la prenda, la sección *Esperando reposición* dice
cuántas personas esperan cada talla y color. Al subir el stock desde la celda, si a alguien que
esperaba ya le alcanza, se abre la hoja *Volvió la 30 Negro* con un renglón por persona: *Avisar por
WhatsApp* (mensaje listo) y *Ya avisé*. **"Ya avisé" no se guarda**: solo oculta a la persona mientras
la hoja está abierta, y si cierras la hoja sin avisar, esas personas ya no aparecen (ya hay stock).
Una persona que preguntó varias veces cuenta una vez; sin teléfono solo está *Ya avisé*.

**Seguimiento (10.3).** *Inicio → Seguimiento → Ver todas* (`/seguimiento`):
- *Sin cerrar*: su movimiento más reciente en una consulta o cotización tiene **3 días o más** y no
  apartó ni compró después.
- *Inactivas*: su última compra entregada fue hace **60 días o más** y no tiene nada abierto.

Los números son las constantes `STALE_QUOTE_DAYS` e `INACTIVE_DAYS` de
`src/features/customers/logic.ts`. No recuerda a quién ya escribiste: sigue en la lista hasta que
compre o haya otro movimiento.

**Liberar apartados vencidos (10.4).** *Pedidos → Apartado → Liberar vencidos (N)* (y en *Apartados
por vencer* de Inicio). La hoja lista los apartados con fecha límite pasada y cuánto stock vuelve; al
confirmar los cancela uno por uno (el stock vuelve por la regla normal) y, si alguno falla, sigue con
los demás y avisa (*Liberados 4, 1 falló*). Los apartados **con abono** vienen sin marcar y piden una
segunda confirmación: la app **no mueve el dinero cobrado**, hay que devolverlo o acordarlo con la
clienta.

**Si no llega el mensaje de WhatsApp**
- El teléfono del cliente debe estar con código de país (se guarda en formato `+505…`); si el chat
  abre vacío o en otro número, corrige el teléfono en la ficha del cliente.
- Si no pasa nada al tocar el botón, el navegador pudo bloquear la ventana nueva: permite ventanas
  emergentes para el sitio, o prueba desde Chrome/Safari y no desde un navegador integrado de otra app.
- Sin WhatsApp instalado, `wa.me` abre WhatsApp Web: hay que iniciar sesión ahí.
- Si compartir una prenda sale sin foto: es lo esperado cuando el navegador no comparte archivos
  (algunos de escritorio); en el celular debería salir con foto. Si tampoco sale ahí, revisa que la
  prenda tenga foto y que cargue (la foto debe poder descargarse del Storage de Supabase).

**Prueba manual en un celular real (Fase 10):**
- [ ] Compartir una prenda **con foto** en Android y en iPhone, con una foto real de Supabase:
      llega la foto y el texto, sin precio mayorista.
- [ ] Registrar dos consultas sobre una talla agotada, reponerla desde la celda y avisar por WhatsApp
      a una persona y marcar *Ya avisé* a la otra.
- [ ] *Seguimiento*: abrir `/seguimiento` y tocar *Escribir*; el chat abre con el mensaje.
- [ ] Crear un apartado con fecha límite pasada (o esperar a que venza uno) y liberarlo; si tiene
      abono, ver la segunda confirmación y comprobar que el stock sube.


## 12. Personal autorizado y panel de administración (Etapa 5, Fase 11)

**Requisito en la nube:** 0010, 0011 y 0012 aplicadas **antes** de desplegar este código
(`docs/supabase-nube.md` §1.1–§1.3). La app nueva llama a `my_access` al entrar: sin 0011, nadie
pasa de la pantalla de carga ("No se pudo cargar tu tienda").

**Roles (fijos)**

| Rol en la app | Puede |
|---|---|
| Dueña (`owner`) | Todo: catálogo, ventas, clientes, Ajustes (incluido el catálogo público), Usuarios y permisos, Historial |
| Administra catálogo (`catalog_manager`) | Prendas, fotos, tallas, colores, precios, existencias, publicar/ocultar, categorías, importar catálogo; además vende y atiende clientes. Ve `/admin` sin Ajustes, Usuarios ni Historial |
| Vendedora (`seller`) | Cotiza, aparta, cobra, entrega, cancela; clientes (también importar). Ve el catálogo y el stock sin editarlos |

La base de datos aplica estos permisos (RLS y funciones); la app solo oculta lo que no se puede usar.

**Invitar a una persona**
1. Dueña: *Inicio → ícono de Administración → Usuarios y permisos → Invitar persona*.
2. Escribe su correo y elige el rol → *Invitar*. La app **no envía correo de invitación**: en la
   hoja "Invitación registrada" toca *WhatsApp* o *Copiar* y mándale el mensaje (dice el link y
   qué correo usar).
3. La persona abre el link, escribe **ese mismo correo** y el código de 6 dígitos que le llega.
   Al entrar queda dentro de la tienda con su rol (no ve la pantalla "Crea tu tienda").
4. Mientras no entre, la invitación sale en *Invitaciones pendientes*: ahí se puede volver a
   compartir o *Revocar*. Invitar de nuevo al mismo correo cambia el rol de la invitación.

**Cambiar rol, suspender, quitar.** En *Usuarios y permisos* toca a la persona. *Suspender* le
corta el acceso en su siguiente acción (ve "Acceso suspendido") sin borrar nada; *Reactivar* lo
devuelve. *Quitar de la tienda* borra su acceso (lo que hizo queda en el historial); para volver hay
que invitarla otra vez. A una dueña (ni a ti misma) no se la cambia desde la app.

**Historial.** *Administración → Historial de actividad* (solo dueña): cambios de prendas (alta,
precio, publicar/ocultar, nombre/categoría, fotos agregadas/cambiadas/quitadas), variantes (alta,
stock **manual**, precio especial), importaciones (una entrada por archivo), ajustes y catálogo
público, y personal (invitar, revocar, entrar, rol, suspender, reactivar, quitar). El stock que mueven
los pedidos **no** aparece (ya está en cada pedido). Lo hecho desde el SQL Editor sale como
"Sistema". Las fotos se anotan al guardar la prenda.

**Demo (sin Supabase).** En el header hay un selector *Demo: Dueña / Administra catálogo /
Vendedora* para ver la app con cada rol. Solo existe en modo demo.

**Problemas frecuentes**

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| La persona invitada ve "Crea tu tienda" | Entró con un correo distinto al invitado, o la invitación fue revocada | Revisar el correo exacto en *Invitaciones pendientes*; que cierre sesión y entre con ese correo. **No debe crear tienda**: si la crea, ya no puede unirse (una cuenta = una tienda) |
| "Esta cuenta ya pertenece a otra tienda" | Ese correo ya creó su tienda o está en otra | Invitar otro correo de la persona, o quitarla de la otra tienda primero |
| "Ese correo ya es parte de la tienda" | Ya tiene acceso | Buscarla en *Personas con acceso* |
| Ve "Acceso suspendido" | La dueña la suspendió | Dueña: *Usuarios y permisos → Reactivar acceso* |
| Ve "No tienes permiso para ver esto" | Su rol no incluye esa pantalla | Es lo esperado; si debe usarla, cambiarle el rol |
| "La tienda debe tener al menos una dueña activa" (SQL) | Se intentó quitar/suspender a la última dueña | Primero dar rol de dueña a otra persona (SQL §8) |
| No se puede abrir *Ajustes* con una cuenta que antes podía | Desde 0011 Ajustes es solo de la dueña | Hacerlo con la cuenta de la dueña |
| Inicio se queda en "No se pudo cargar tu tienda" | Falta 0011 en la nube | Aplicar §1.1 de `docs/supabase-nube.md` |
| El historial está vacío | Falta 0012, o aún no hubo cambios después de aplicarla (no hay historial hacia atrás) | §1.2 de `docs/supabase-nube.md` |

**Prueba manual con tres cuentas (después de aplicar 0010–0012 y desplegar)**
- [ ] Dueña: invitar un correo tuyo de prueba como *Administra catálogo* y otro como *Vendedora*.
- [ ] Entrar con cada uno (ventana privada): quedan dentro de la tienda, sin "Crea tu tienda".
- [ ] Vendedora: no ve Ajustes ni Administración; en una prenda no hay lápiz ni interruptor y el
      stock no se toca; sí cotiza y aparta. Abrir `/ajustes` a mano → "No tienes permiso".
- [ ] Administra catálogo: crea una prenda con foto, cambia stock y la oculta; `/ajustes` → sin permiso.
- [ ] Dueña: en *Historial* aparecen esos cambios con el correo de quien los hizo; apartar un pedido
      no agrega "Ajustó el stock".
- [ ] Dueña: suspender a la vendedora → ella ve "Acceso suspendido"; reactivar → vuelve a entrar.
- [ ] El catálogo público (`/c/<link>`) se ve igual que antes.
