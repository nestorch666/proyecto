# Conectar la app a tu proyecto de Supabase (nube)

Guía de la tarea 8.3. Solo hace falta hacerla una vez por proyecto.

## 1. Crear las tablas (SQL Editor)

En Supabase: **SQL Editor → New query**. Pega y ejecuta (**Run**) **uno por uno y en este orden**
el contenido de estos archivos (si ya corriste las anteriores, pega solo las que falten) de `supabase/migrations/`:

| # | Archivo | Qué hace |
|---|---|---|
| 1 | `0001_init.sql` | Tablas, tipos y triggers |
| 2 | `0002_rls.sql` | Seguridad: cada tienda solo ve lo suyo |
| 3 | `0003_rpc.sql` | Funciones atómicas (apartar, entregar, abonar, correlativo) |
| 4 | `0004_onboarding.sql` | `create_store`: alta de tienda en el primer ingreso |
| 5 | `0005_storage.sql` | Fotos de prendas: bucket público `product-photos` y permisos por tienda (8.4) |
| 6 | `0006_metrics.sql` | Métricas del Inicio: función `dashboard_metrics` en la zona horaria de la tienda (8.7) |
| 7 | `0007_import.sql` | Importación por CSV: funciones `import_catalog` e `import_customers` (todo o nada, 8.8) |
| 8 | `0008_catalog_columns.sql` | Catálogo público, parte 1: columnas nuevas (link, WhatsApp, contacto de la solicitud, presentaciones) y el canal `catalogo` (9.2) |
| 9 | `0009_public_catalog.sql` | Catálogo público, parte 2: funciones abiertas al público `public_catalog` y `submit_catalog_request`, límites anti-spam, `mark_order_seen` y `set_order_customer` (9.5) |
| 10 | `0010_member_roles.sql` | Personal, parte 1: rol `catalog_manager` (administradora de catálogo) (11.1) |
| 11 | `0011_staff_access.sql` | Personal, parte 2: estados (activa/suspendida), invitaciones, permisos por rol y funciones del personal; siempre una dueña activa (11.1). Ver §1.1 |
| 12 | `0012_activity_log.sql` | Historial de actividad: tabla `activity_log` (solo la dueña la lee) y triggers que anotan cambios de catálogo, fotos, stock manual, ajustes y personal (11.2). Ver §1.2 |

**0008 y 0009 se ejecutan en consultas separadas** (Postgres no deja usar un valor de enum recién
agregado en la misma transacción). Al correr 0009 el editor avisa de una "operación destructiva"
por un `drop trigger`: es esperado, confirma. Después pega las consultas de verificación que están
comentadas al final de 0009; la primera debe devolver **exactamente** `public_catalog` y
`submit_catalog_request` (son las únicas funciones que el público sin sesión puede ejecutar).

**0010 y 0011 también van en consultas separadas** (mismo motivo: un valor nuevo de enum).
Antes de aplicarlas en producción sigue el procedimiento de §1.1.

**No pegues** `supabase/seed.sql` (es solo para desarrollo local y está vacío) ni nada de
`supabase/tests/` (son pruebas para la base local). Cada archivo debe terminar con
"Success. No rows returned"; si uno falla, no sigas con el siguiente y avisa del error.

### 1.1 Aplicar 0010 y 0011 en producción (Fase 11.1)

Qué cambia para quien usa la app: **nada para la dueña** (sigue pudiendo todo). Si hoy hay otra
persona en la tienda con rol `seller`, desde 0011 **ya no puede editar catálogo ni ajustes** (solo
vender). Las migraciones no borran datos. La app actual funciona igual con la base nueva, así que
no hace falta desplegar código al mismo tiempo.

**Antes (respaldo)**

1. Respaldo de la base, cualquiera de estas dos:
   - Plan de pago: **Database → Backups**, confirma que hay una copia de hoy.
   - Plan gratuito: la exportación `pg_dump` de `docs/operacion.md` §5 (con fecha en el nombre).
2. Guarda el personal actual (SQL Editor → Run → botón de exportar CSV del resultado):

   ```sql
   -- ¿Ya está aplicada? Debe decir false.
   select exists (select 1 from pg_type where typname = 'member_status') as ya_aplicada;
   -- Personal actual de cada tienda.
   select m.store_id, u.email, m.role, m.created_at
   from public.store_members m join auth.users u on u.id = m.user_id
   order by 1, 3;
   ```

**Aplicar** (SQL Editor, una consulta por archivo, en este orden)

1. Pega `0010_member_roles.sql` completo → Run → "Success. No rows returned".
2. **New query**, pega `0011_staff_access.sql` completo → Run. El editor puede avisar de una
   "operación destructiva" (son `drop policy` que se reemplazan por las nuevas, y `revoke`): es
   esperado, confirma. Debe terminar en "Success".

**Verificar** (las consultas están comentadas al final de 0011)

| Consulta | Resultado esperado |
|---|---|
| `select unnest(enum_range(null::public.member_role));` | `owner`, `seller`, `catalog_manager` |
| `select role, status, email from public.store_members;` | todas `active` y con correo |
| tiendas sin dueña activa (consulta 3) | 0 filas |
| funciones que ejecuta `anon` (consulta 4) | **exactamente** `public_catalog` y `submit_catalog_request` |
| `select has_table_privilege('authenticated', 'public.store_members', 'INSERT, UPDATE, DELETE');` | `false` |

Después, en el celular con tu cuenta de dueña: abre una prenda y cambia su stock, edita Ajustes y
guarda, y cotiza un pedido. Todo debe funcionar como antes. Abre el link del catálogo en una
pestaña privada: debe verse igual.

**Si alguien que ya era `seller` debe seguir editando el catálogo** (hasta que llegue la pantalla
de Usuarios en 11.5), en el SQL Editor:

```sql
update public.store_members set role = 'catalog_manager' where email = 'correo@ejemplo.com';
```

**Si algo sale mal:** pega `supabase/rollback/0011_staff_access_down.sql` (vuelve los permisos a
como estaban, sin borrar datos; probado en PostgreSQL 16) y avisa del error. Si hubiera algo peor,
restaura el respaldo del paso 1.

### 1.2 Aplicar 0012 en producción (Fase 11.2)

Requisito: 0010 y 0011 ya aplicadas (§1.1). 0012 **no borra ni cambia datos**: crea la tabla del
historial, sus triggers y reemplaza dos funciones por versiones equivalentes que además anotan
(`apply_stock`, que mueve stock de los pedidos, e `import_catalog`). Quien usa la app no nota
nada; el historial empieza vacío y se llena desde ese momento (no hay historial hacia atrás).

**Antes (respaldo)**: el mismo respaldo de §1.1, paso 1 (Backups de hoy o `pg_dump` con fecha).
Comprueba que no esté aplicada todavía:

```sql
select to_regclass('public.activity_log') is not null as ya_aplicada;   -- debe decir false
select exists (select 1 from pg_type where typname = 'member_status') as tiene_0011; -- debe decir true
```

**Aplicar**: New query → pega `0012_activity_log.sql` completo → Run → "Success". (Puede salir el
aviso de "operación destructiva" por los `revoke`: es esperado.)

**Verificar** (las consultas están comentadas al final de 0012)

| Consulta | Resultado esperado |
|---|---|
| `select count(*) from public.activity_log;` | `0` |
| `select has_table_privilege('authenticated', 'public.activity_log', 'INSERT, UPDATE, DELETE');` | `false` |
| funciones que ejecuta `anon` (consulta 4 de 0011) | sigue siendo **exactamente** `public_catalog` y `submit_catalog_request` |
| cambia el precio de una prenda en la app y luego `select action, actor_email from public.activity_log order by id desc limit 5;` | `product.price_changed` con tu correo |

Después: cotiza y aparta un pedido (el stock baja como antes y **no** aparece en el historial
como ajuste), cancélalo (el stock vuelve) y abre el catálogo público en una pestaña privada.

**Si algo sale mal:** pega `supabase/rollback/0012_activity_log_down.sql`. Quita los triggers y
devuelve `apply_stock` e `import_catalog` a su versión anterior; la tabla y lo ya anotado se quedan
(probado en PostgreSQL 16). Si hubiera algo peor, restaura el respaldo.

### 1.3 Orden para salir con la Etapa 5 (personal y panel)

1. Respaldo de hoy (§1.1, paso 1).
2. 0010 → 0011 → verificar (§1.1).
3. 0012 → verificar (§1.2).
4. **Después**, desplegar el código (merge a `main`; Vercel despliega). El código nuevo necesita
   0011 (`my_access`); el código anterior funciona con 0010–0012 aplicadas, así que aplicar primero
   no rompe nada mientras tanto.
5. Pruebas de humo contra producción (`docs/operacion.md` §4: ahora también comprueban que sin
   sesión no se leen personal, invitaciones ni historial, y que las funciones del personal piden
   sesión) y la prueba manual con tres cuentas (`docs/operacion.md` §12).

Si algo falla después del paso 4: volver al despliegue anterior en Vercel (`docs/operacion.md` §6);
las migraciones pueden quedarse. Solo si el problema es de la base: `rollback/0012_…_down.sql` y
luego `rollback/0011_…_down.sql` (en ese orden).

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
