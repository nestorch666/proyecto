-- 0009_public_catalog · funciones públicas del catálogo y límites (Etapa 3, tarea 9.5)
--
-- Para pegar en el SQL Editor de Supabase DESPUÉS de 0008_catalog_columns.sql
-- (ejecuta cada archivo por separado: 0008 agrega el valor 'catalogo' al enum de canales).
--
-- Acceso anónimo: el rol `anon` sigue SIN poder leer ninguna tabla. Solo puede ejecutar
-- estas dos funciones (SECURITY DEFINER, `search_path = ''`):
--
--   public.public_catalog(slug text)                 -> jsonb  (tienda + prendas activas)
--   public.submit_catalog_request(slug text, request jsonb) -> jsonb  {orderNumber}
--
-- Equivalen a `PublicCatalogRepo` del mock (`src/data/mock/memoryRepos.ts`), que es la
-- especificación. Errores (message = código; detail = texto):
--   not_found     detail 'catalog' (link inexistente o apagado) | 'variant'
--   invalid_input detail texto legible (nombre, teléfono, prendas o cantidades inválidas)
--   rate_limited  detail 'phone' (3 por hora por teléfono) | 'store' (60 por hora en la tienda)
--
-- Para la tienda (usuarios con sesión):
--   public.mark_order_seen(order_id)                 -> uuid  (marca la solicitud como vista)
--   public.set_order_customer(order_id, customer_id) -> uuid  (vincula el cliente sin tocar las prendas)
--
-- Además: palabras reservadas del link también en la base, 'catalogo' permitido al
-- reemplazar una consulta (cotizar una solicitud) y `updated_at` que no cambia al marcar vista.

-- ------------------------------------------------- Link: palabras reservadas
-- Misma lista que RESERVED_SLUGS en `src/features/publicCatalog/logic.ts` (hay un test que
-- las compara). Son rutas de la app o nombres que no deben ser el link de una tienda.

alter table public.settings
  add constraint settings_slug_not_reserved check (
    slug is null or slug <> all (array[
      'acceso', 'bienvenida', 'catalogo', 'cotizar', 'pedidos', 'clientes',
      'ajustes', 'dev', 'c', 'admin', 'api', 'assets', 'icons', 'demo'
    ])
  );

-- Límite por teléfono: cuenta las solicitudes recientes de un número en una tienda.
create index orders_store_contact_phone_idx
  on public.orders (store_id, contact_phone, created_at desc);

-- ------------------------------------------- updated_at al marcar como vista
-- Marcar una solicitud como vista no es una edición del pedido: no cambia `updated_at`
-- (igual que `markSeen` en el mock). Cualquier otro UPDATE sigue actualizándolo.

drop trigger orders_set_updated_at on public.orders;
create trigger orders_set_updated_at before update on public.orders
  for each row
  when (new.seen_at is not distinct from old.seen_at)
  execute function public.set_updated_at();

-- ------------------------------------------------------------- Auxiliares

-- Prendas de cada presentación (igual que CATALOG_PACK_UNITS del dominio).
create function app_private.pack_units(p_pack text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_pack
    when 'unit' then 1
    when 'third' then 3
    when 'half_dozen' then 6
    when 'dozen' then 12
  end
$$;

-- Líneas de una solicitud con precio y presentación resueltos. Solo variantes de la tienda
-- cuyo producto está activo; si falta alguna, quien llama lo detecta contando filas.
-- Precio de venta (priceOverride o base): el mayorista se aplica al cotizar.
create function app_private.catalog_lines(p_store_id uuid, p_items jsonb)
returns table (
  "position" integer,
  variant_id uuid,
  product_name text,
  size text,
  color text,
  unit_price bigint,
  qty integer,
  pack text,
  pack_count integer
)
language sql
stable
set search_path = ''
as $$
  select
    (l.ord - 1)::integer,
    v.id,
    p.name,
    v.size,
    v.color,
    coalesce(v.price_override, p.price),
    (l.value ->> 'packCount')::integer * app_private.pack_units(l.value ->> 'pack'),
    l.value ->> 'pack',
    (l.value ->> 'packCount')::integer
  from jsonb_array_elements(p_items) with ordinality as l (value, ord)
  join public.variants v
    on v.id = (l.value ->> 'variantId')::uuid and v.store_id = p_store_id
  join public.products p
    on p.id = v.product_id and p.store_id = p_store_id and p.active
  order by l.ord
$$;

-- ------------------------------------------------- Catálogo público (anon)

create function public.public_catalog(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_settings public.settings;
  v_products jsonb;
begin
  -- Link inexistente o apagado: misma respuesta, no se revela cuál de los dos es.
  select s.* into v_settings
  from public.settings s
  where s.slug = p_slug and s.catalog_enabled;
  if not found then
    raise exception 'not_found' using detail = 'catalog';
  end if;

  -- Solo campos públicos: precio de venta y disponible/agotado (nunca stock, mayorista ni costos).
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'category', p.category,
      'photoUrl', p.photo_url,
      'price', p.price,
      'variants', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', v.id,
            'size', v.size,
            'color', v.color,
            'available', v.stock > 0
          )
          order by v.created_at, v.id
        )
        from public.variants v
        where v.product_id = p.id and v.store_id = p.store_id
      ), '[]'::jsonb)
    )
    order by p.created_at desc, p.id
  ), '[]'::jsonb)
  into v_products
  from public.products p
  where p.store_id = v_settings.store_id and p.active;

  -- Los campos opcionales vacíos (foto, WhatsApp) se omiten, como en el esquema del dominio.
  return jsonb_strip_nulls(jsonb_build_object(
    'storeName', v_settings.store_name,
    'currency', v_settings.currency,
    'locale', v_settings.locale,
    'whatsappPhone', v_settings.whatsapp_phone,
    'products', v_products
  ));
end;
$$;

-- ----------------------------------------------- Solicitud del catálogo (anon)

create function public.submit_catalog_request(p_slug text, p_request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_lines constant integer := 10;      -- CATALOG_LIMITS.maxLines
  c_max_units constant integer := 240;     -- CATALOG_LIMITS.maxUnits
  c_phone_per_hour constant integer := 3;
  c_store_per_hour constant integer := 60;
  v_store uuid;
  v_name text;
  v_phone text;
  v_items jsonb;
  v_units bigint;
  v_found integer;
  v_total bigint;
  v_customer_id uuid;
  v_number integer;
  v_order_id uuid;
  v_recent integer;
begin
  -- 1. El link debe existir y estar activo.
  select s.store_id into v_store
  from public.settings s
  where s.slug = p_slug and s.catalog_enabled;
  if not found then
    raise exception 'not_found' using detail = 'catalog';
  end if;

  -- 2. Validación (mismas reglas que CatalogRequestSchema).
  if p_request is null or jsonb_typeof(p_request) <> 'object' then
    raise exception 'invalid_input' using detail = 'Solicitud inválida';
  end if;
  if jsonb_typeof(p_request -> 'name') is distinct from 'string' then
    raise exception 'invalid_input' using detail = 'Escribe tu nombre';
  end if;
  v_name := btrim(p_request ->> 'name');
  if length(v_name) < 2 or length(v_name) > 60 then
    raise exception 'invalid_input' using detail = 'Escribe tu nombre (2 a 60 letras)';
  end if;
  if jsonb_typeof(p_request -> 'phone') is distinct from 'string'
     or (p_request ->> 'phone') !~ '^\+[0-9]{8,15}$' then
    raise exception 'invalid_input' using detail = 'Revisa tu número de teléfono';
  end if;
  v_phone := p_request ->> 'phone';

  v_items := p_request -> 'items';
  if jsonb_typeof(v_items) is distinct from 'array'
     or jsonb_array_length(v_items) < 1
     or jsonb_array_length(v_items) > c_max_lines then
    raise exception 'invalid_input' using detail = 'Elige entre 1 y 10 prendas';
  end if;
  -- Cada línea: variante (uuid), presentación conocida y 1 a 20 presentaciones (entero).
  if exists (
    select 1
    from jsonb_array_elements(v_items) e
    where jsonb_typeof(e) <> 'object'
      or jsonb_typeof(e -> 'variantId') is distinct from 'string'
      or (e ->> 'variantId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(e -> 'pack') is distinct from 'string'
      or (e ->> 'pack') not in ('unit', 'third', 'half_dozen', 'dozen')
      or jsonb_typeof(e -> 'packCount') is distinct from 'number'
      or (e ->> 'packCount') !~ '^([1-9]|1[0-9]|20)$'
  ) then
    raise exception 'invalid_input' using detail = 'Revisa las prendas y cantidades';
  end if;
  select sum((e ->> 'packCount')::integer * app_private.pack_units(e ->> 'pack'))
  into v_units
  from jsonb_array_elements(v_items) e;
  if v_units > c_max_units then
    raise exception 'invalid_input' using detail = 'Máximo 240 prendas por solicitud';
  end if;

  -- 3. Campo trampa lleno = bot: se responde como si hubiera funcionado, sin guardar nada
  --    (ni gastar un número de pedido).
  if btrim(coalesce(p_request ->> 'website', '')) <> '' then
    select st.last_order_number + 1 into v_number
    from public.stores st where st.id = v_store;
    return jsonb_build_object('orderNumber', '#' || lpad(v_number::text, 4, '0'));
  end if;

  -- 4. Límites. El candado evita que dos envíos simultáneos del mismo teléfono pasen juntos.
  perform pg_advisory_xact_lock(hashtextextended(v_store::text || v_phone, 0));
  select count(*) into v_recent
  from public.orders o
  where o.store_id = v_store
    and o.channel = 'catalogo'
    and o.contact_phone = v_phone
    and o.created_at > now() - interval '1 hour';
  if v_recent >= c_phone_per_hour then
    raise exception 'rate_limited' using detail = 'phone';
  end if;
  select count(*) into v_recent
  from public.orders o
  where o.store_id = v_store
    and o.channel = 'catalogo'
    and o.created_at > now() - interval '1 hour';
  if v_recent >= c_store_per_hour then
    raise exception 'rate_limited' using detail = 'store';
  end if;

  -- 5. Prendas: todas deben ser variantes activas de ESTA tienda.
  select count(*), coalesce(sum(l.unit_price * l.qty), 0)
  into v_found, v_total
  from app_private.catalog_lines(v_store, v_items) l;
  if v_found <> jsonb_array_length(v_items) then
    raise exception 'not_found' using detail = 'variant';
  end if;

  -- 6. Si el teléfono ya es de un cliente, se vincula sin modificar sus datos.
  select c.id into v_customer_id
  from public.customers c
  where c.store_id = v_store and c.phone = v_phone;

  -- 7. Pedido "Preguntó" (canal catálogo). No aparta stock.
  update public.stores
  set last_order_number = last_order_number + 1
  where id = v_store
  returning last_order_number into v_number;

  insert into public.orders (
    store_id, number, customer_id, status, channel, delivery_fee, discount,
    total, paid_amount, contact_name, contact_phone
  ) values (
    v_store, v_number, v_customer_id, 'inquiry', 'catalogo', 0, 0,
    v_total, 0, v_name, v_phone
  ) returning id into v_order_id;

  insert into public.order_items (
    store_id, order_id, variant_id, position, product_name, size, color,
    unit_price, qty, pack, pack_count
  )
  select v_store, v_order_id, l.variant_id, l."position", l.product_name, l.size,
         l.color, l.unit_price, l.qty, l.pack::public.catalog_pack, l.pack_count
  from app_private.catalog_lines(v_store, v_items) l;

  return jsonb_build_object('orderNumber', '#' || lpad(v_number::text, 4, '0'));
end;
$$;

-- ------------------------------------------------ Solicitudes en el CRM (tienda)

-- Marca la solicitud como vista (idempotente: no la vuelve a marcar ni cambia `updated_at`).
create function public.mark_order_seen(p_order_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store uuid;
begin
  select o.store_id into v_store from public.orders o where o.id = p_order_id;
  -- Quien no es miembro recibe lo mismo que si el pedido no existiera.
  if auth.uid() is null or v_store is null or not public.is_store_member(v_store) then
    raise exception 'not_found' using detail = 'order';
  end if;

  update public.orders
  set seen_at = now()
  where id = p_order_id and seen_at is null;

  return p_order_id;
end;
$$;

-- Vincula el pedido con un cliente de la misma tienda sin rehacer las prendas
-- (`update_order` las reemplaza y se perdería la presentación elegida).
create function public.set_order_customer(p_order_id uuid, p_customer_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store uuid;
begin
  select o.store_id into v_store from public.orders o where o.id = p_order_id;
  if auth.uid() is null or v_store is null or not public.is_store_member(v_store) then
    raise exception 'not_found' using detail = 'order';
  end if;

  perform 1 from public.orders where id = p_order_id for update;
  if not exists (
    select 1 from public.customers c
    where c.id = p_customer_id and c.store_id = v_store
  ) then
    raise exception 'not_found' using detail = 'customer';
  end if;

  update public.orders
  set customer_id = p_customer_id
  where id = p_order_id;

  return p_order_id;
end;
$$;

-- ----------------------------------- Cotizar una solicitud (canal 'catalogo')
-- `place_order` (0003) rechazaba el canal 'catalogo': al armar la cotización de una
-- solicitud el pedido conserva su canal. Es la misma función de 0003 con una sola
-- diferencia: el canal acepta también 'catalogo'. Contacto, vista y presentación no se tocan
-- (las prendas se reemplazan, así que la presentación por línea se pierde, como en el mock).

create or replace function app_private.place_order(
  p_store_id uuid,
  p_input jsonb,
  p_existing_id uuid
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_existing public.orders;
  v_status public.order_status;
  v_channel public.order_channel;
  v_customer_id uuid;
  v_tags text[];
  v_items jsonb := coalesce(p_input -> 'items', '[]'::jsonb);
  v_qty bigint;
  v_wholesale boolean;
  v_found integer;
  v_sub bigint;
  v_delivery bigint := 0;
  v_discount bigint := 0;
  v_total bigint;
  v_dtype text;
  v_dval numeric;
  v_raw numeric;
  v_days integer;
  v_due timestamptz;
  v_now timestamptz := now();
  v_paid bigint := 0;
  v_pay_amount bigint;
  v_pay_method public.payment_method;
  v_order_id uuid;
  v_number integer;
  v_changed timestamptz := now();
  v_created timestamptz := now();
  v_n numeric;
begin
  -- Entrada
  if jsonb_typeof(v_items) <> 'array' then
    raise exception 'invalid_input' using detail = 'items debe ser una lista';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_items) e
    where jsonb_typeof(e -> 'qty') <> 'number'
      or (e ->> 'qty')::numeric <> trunc((e ->> 'qty')::numeric)
      or (e ->> 'qty')::numeric < 1
      or (e ->> 'variantId') is null
  ) then
    raise exception 'invalid_input' using detail = 'Cada prenda necesita variantId y qty entero >= 1';
  end if;

  v_status := case coalesce(p_input ->> 'status', 'quoted')
    when 'inquiry' then 'inquiry'
    when 'quoted' then 'quoted'
    when 'reserved' then 'reserved'
    when 'delivered' then 'delivered'
    else null
  end;
  if v_status is null then
    raise exception 'invalid_input' using detail = 'Estado inicial no permitido';
  end if;
  if (p_input ->> 'channel') is null
     or (p_input ->> 'channel') not in ('whatsapp', 'instagram', 'facebook', 'tienda', 'catalogo') then
    raise exception 'invalid_input' using detail = 'Canal inválido';
  end if;
  v_channel := (p_input ->> 'channel')::public.order_channel;

  if p_input ? 'deliveryFee' and jsonb_typeof(p_input -> 'deliveryFee') <> 'null' then
    v_n := (p_input ->> 'deliveryFee')::numeric;
    if v_n <> trunc(v_n) or v_n < 0 then
      raise exception 'invalid_input' using detail = 'deliveryFee inválido';
    end if;
    v_delivery := v_n::bigint;
  end if;

  -- Pedido existente (update): se bloquea primero.
  if p_existing_id is not null then
    select * into v_existing
    from public.orders
    where id = p_existing_id and store_id = p_store_id
    for update;
    if not found then
      raise exception 'not_found' using detail = 'order';
    end if;
    if v_existing.status not in ('inquiry', 'quoted') then
      raise exception 'invalid_transition'
        using detail = jsonb_build_object('from', v_existing.status, 'to', v_status)::text;
    end if;
    v_paid := v_existing.paid_amount;
    v_created := v_existing.created_at;
    if v_existing.status = v_status then
      v_changed := v_existing.status_changed_at;
    end if;
  end if;

  -- Cliente (opcional) y regla mayorista (≥ mínimo de prendas o etiqueta "mayorista").
  if (p_input ->> 'customerId') is not null then
    v_customer_id := (p_input ->> 'customerId')::uuid;
    select c.tags into v_tags
    from public.customers c
    where c.id = v_customer_id and c.store_id = p_store_id;
    if not found then
      raise exception 'not_found' using detail = 'customer';
    end if;
  end if;
  select coalesce(sum((e ->> 'qty')::bigint), 0) into v_qty
  from jsonb_array_elements(v_items) e;
  v_wholesale := v_qty >= app_private.wholesale_min_qty()
    or exists (
      select 1 from unnest(coalesce(v_tags, '{}')) t
      where lower(btrim(t)) = 'mayorista'
    );

  -- Precios
  select count(*), coalesce(sum(l.unit_price * l.qty), 0)
  into v_found, v_sub
  from app_private.priced_lines(p_store_id, v_items, v_wholesale) l;
  if v_found <> jsonb_array_length(v_items) then
    raise exception 'not_found' using detail = 'variant';
  end if;

  if p_input ? 'discount' and jsonb_typeof(p_input -> 'discount') = 'object' then
    v_dtype := p_input -> 'discount' ->> 'type';
    v_dval := (p_input -> 'discount' ->> 'value')::numeric;
    if v_dtype = 'percent' then
      -- percentOf: basis points redondeados, luego redondeo al centavo.
      v_raw := round(v_sub::numeric * round(v_dval * 100) / 10000);
    elsif v_dtype = 'amount' then
      v_raw := v_dval;
    else
      raise exception 'invalid_input' using detail = 'Tipo de descuento inválido';
    end if;
    v_discount := least(greatest(0, v_raw), v_sub)::bigint;
  end if;
  v_total := v_sub - v_discount + v_delivery;

  -- Abono inicial
  if p_input ? 'initialPayment' and jsonb_typeof(p_input -> 'initialPayment') = 'object' then
    v_pay_amount := (p_input -> 'initialPayment' ->> 'amount')::bigint;
    if (p_input -> 'initialPayment' ->> 'method') is null
       or (p_input -> 'initialPayment' ->> 'method')
          not in ('efectivo', 'transferencia', 'pago_movil', 'otro') then
      raise exception 'invalid_input' using detail = 'Método de pago inválido';
    end if;
    v_pay_method := (p_input -> 'initialPayment' ->> 'method')::public.payment_method;
    if v_pay_amount is null or v_pay_amount <= 0 then
      raise exception 'invalid_payment' using detail = 'El abono debe ser mayor a 0';
    end if;
    if v_pay_amount > v_total - v_paid then
      raise exception 'invalid_payment' using detail = 'El abono supera el total';
    end if;
  end if;

  -- Stock al apartar/entregar en el mismo acto (todo o nada).
  if v_status in ('reserved', 'delivered') then
    perform app_private.apply_stock(p_store_id, v_items, -1);
  end if;

  -- Fecha límite del apartado
  if v_status = 'reserved' then
    if (p_input ->> 'dueDate') is not null then
      v_due := (p_input ->> 'dueDate')::timestamptz;
    else
      select s.reservation_days into v_days
      from public.settings s where s.store_id = p_store_id;
      v_due := v_now + make_interval(days => coalesce(v_days, 7));
    end if;
  end if;

  -- Guardar
  if p_existing_id is null then
    update public.stores
    set last_order_number = last_order_number + 1
    where id = p_store_id
    returning last_order_number into v_number;
    insert into public.orders (
      store_id, number, customer_id, status, channel, delivery_fee, discount,
      total, paid_amount, due_date, created_at, status_changed_at
    ) values (
      p_store_id, v_number, v_customer_id, v_status, v_channel, v_delivery,
      v_discount, v_total, coalesce(v_pay_amount, 0), v_due, v_now, v_now
    ) returning id into v_order_id;
  else
    v_order_id := p_existing_id;
    update public.orders
    set customer_id = v_customer_id,
        status = v_status,
        channel = v_channel,
        delivery_fee = v_delivery,
        discount = v_discount,
        total = v_total,
        paid_amount = v_paid + coalesce(v_pay_amount, 0),
        due_date = v_due,
        status_changed_at = v_changed
    where id = v_order_id;
    delete from public.order_items where order_id = v_order_id;
  end if;

  insert into public.order_items (
    store_id, order_id, variant_id, position, product_name, size, color, unit_price, qty
  )
  select p_store_id, v_order_id, l.variant_id, l."position", l.product_name,
         l.size, l.color, l.unit_price, l.qty
  from app_private.priced_lines(p_store_id, v_items, v_wholesale) l;

  if v_pay_amount is not null then
    insert into public.payments (store_id, order_id, amount, method)
    values (p_store_id, v_order_id, v_pay_amount, v_pay_method);
  end if;

  return v_order_id;
end;
$$;

-- ----------------------------------------------------------------- Permisos
-- `revoke ... from public` quita el permiso que Postgres da por defecto a todos.

-- Función de trigger de 0001: no es una API (Supabase la deja ejecutable por anon por defecto).
revoke all on function public.set_updated_at() from public, anon, authenticated;

revoke all on function app_private.pack_units(text) from public, anon, authenticated;
revoke all on function app_private.catalog_lines(uuid, jsonb) from public, anon, authenticated;
revoke all on function app_private.place_order(uuid, jsonb, uuid) from public, anon, authenticated;

revoke all on function public.public_catalog(text) from public, anon, authenticated;
revoke all on function public.submit_catalog_request(text, jsonb) from public, anon, authenticated;
revoke all on function public.mark_order_seen(uuid) from public, anon, authenticated;
revoke all on function public.set_order_customer(uuid, uuid) from public, anon, authenticated;

-- Las únicas dos puertas abiertas a quien no tiene sesión.
grant execute on function public.public_catalog(text) to anon, authenticated, service_role;
grant execute on function public.submit_catalog_request(text, jsonb) to anon, authenticated, service_role;
-- Solo para la tienda.
grant execute on function public.mark_order_seen(uuid) to authenticated, service_role;
grant execute on function public.set_order_customer(uuid, uuid) to authenticated, service_role;

-- ------------------------------------------------- Verificación (opcional)
-- Pega estas consultas en el SQL Editor después de aplicar la migración.
--
-- 1) Debe devolver EXACTAMENTE: public_catalog, submit_catalog_request
--    select routine_name from information_schema.routine_privileges
--    where grantee = 'anon' and routine_schema = 'public' and privilege_type = 'EXECUTE'
--    order by 1;
--
-- 2) Con el catálogo activo y su link guardado en Ajustes (cambia 'tu-link'):
--    select public.public_catalog('tu-link');
--
-- 3) Debe fallar con "not_found":
--    select public.public_catalog('no-existe');
