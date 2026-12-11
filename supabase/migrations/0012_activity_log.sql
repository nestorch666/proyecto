-- 0012_activity_log · historial de actividad (Etapa 5, tarea 11.2)
--
-- Para pegar en el SQL Editor de Supabase DESPUÉS de 0011_staff_access.sql.
-- No borra datos. Solo agrega la tabla del historial y triggers que la llenan.
--
-- Quién hizo qué y cuándo, por tienda. Lo llenan SOLO la base de datos (triggers y funciones
-- SECURITY DEFINER); el cliente no puede escribir ni borrar entradas. Solo la DUEÑA las lee.
--
-- Acciones registradas (action · entity_type):
--   product.created · product.updated (nombre/categoría) · product.price_changed
--   product.published · product.hidden
--   product.photo_added · product.photo_replaced · product.photo_removed   (fotos de Storage:
--     se registran al guardar la prenda con la foto nueva, cambiada o quitada; details lleva la
--     ruta anterior y la nueva)
--   variant.created · variant.updated (talla/color) · variant.price_changed
--   variant.stock_changed           (solo ajustes MANUALES; lo que mueven los pedidos no)
--   catalog.imported                (una entrada por importación CSV, con cuántas filas)
--   catalog.enabled · catalog.disabled · catalog.link_changed · settings.updated
--   member.invited · invitation.updated · invitation.revoked
--   member.joined · member.role_changed · member.suspended · member.reactivated · member.removed
--
-- Cambios hechos desde el SQL Editor quedan con actor_id null ("sistema").

-- ------------------------------------------------------------------- Tabla

create table public.activity_log (
  id bigint generated always as identity primary key,
  store_id uuid not null references public.stores (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  -- Copia del correo: el historial se lee aunque la persona ya no esté en la tienda.
  actor_email text,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  entity_type text not null check (length(entity_type) between 1 and 40),
  entity_id text,
  -- Texto corto para mostrar (nombre de la prenda, "Blusa · M Azul", correo...).
  summary text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_log_store_created_idx on public.activity_log (store_id, created_at desc, id desc);
create index activity_log_store_action_idx on public.activity_log (store_id, action, created_at desc);

alter table public.activity_log enable row level security;
revoke all on table public.activity_log from anon, authenticated;
grant select on table public.activity_log to authenticated;

create policy activity_log_select_owner on public.activity_log
  for select to authenticated
  using (public.is_store_owner(store_id));

-- ------------------------------------------------------------- Registrar

create function app_private.log_activity(
  p_store_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_summary text,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  -- La tienda se está borrando (cascada): no hay a qué tienda anotarlo.
  if not exists (select 1 from public.stores s where s.id = p_store_id) then
    return;
  end if;
  insert into public.activity_log
    (store_id, actor_id, actor_email, action, entity_type, entity_id, summary, details)
  values (
    p_store_id,
    v_actor,
    (select lower(u.email) from auth.users u where u.id = v_actor),
    p_action, p_entity_type, p_entity_id, p_summary, coalesce(p_details, '{}'::jsonb)
  );
end;
$$;

-- Importación en curso: los triggers no anotan fila por fila.
create function app_private.activity_bulk()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('app.activity_bulk', true), '') <> ''
$$;

-- ----------------------------------------------------------- Prendas

create function app_private.log_product_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if app_private.activity_bulk() then
    return null;
  end if;

  if tg_op = 'INSERT' then
    perform app_private.log_activity(new.store_id, 'product.created', 'product', new.id::text, new.name,
      jsonb_build_object('category', new.category, 'price', new.price,
        'wholesalePrice', new.wholesale_price, 'active', new.active,
        'photo', new.photo_url is not null));
    return null;
  end if;

  if new.price is distinct from old.price
     or new.wholesale_price is distinct from old.wholesale_price then
    perform app_private.log_activity(new.store_id, 'product.price_changed', 'product', new.id::text, new.name,
      jsonb_build_object('from', old.price, 'to', new.price,
        'wholesaleFrom', old.wholesale_price, 'wholesaleTo', new.wholesale_price));
  end if;

  if new.active is distinct from old.active then
    perform app_private.log_activity(new.store_id,
      case when new.active then 'product.published' else 'product.hidden' end,
      'product', new.id::text, new.name, '{}'::jsonb);
  end if;

  if new.photo_url is distinct from old.photo_url then
    perform app_private.log_activity(new.store_id,
      case
        when old.photo_url is null then 'product.photo_added'
        when new.photo_url is null then 'product.photo_removed'
        else 'product.photo_replaced'
      end,
      'product', new.id::text, new.name,
      jsonb_build_object('from', old.photo_url, 'to', new.photo_url));
  end if;

  if new.name is distinct from old.name or new.category is distinct from old.category then
    perform app_private.log_activity(new.store_id, 'product.updated', 'product', new.id::text, new.name,
      jsonb_strip_nulls(jsonb_build_object(
        'nameFrom', case when new.name is distinct from old.name then old.name end,
        'categoryFrom', case when new.category is distinct from old.category then old.category end,
        'categoryTo', case when new.category is distinct from old.category then new.category end)));
  end if;
  return null;
end;
$$;

create trigger products_log_activity after insert or update on public.products
  for each row execute function app_private.log_product_change();

create function app_private.log_variant_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_label text;
begin
  if app_private.activity_bulk() then
    return null;
  end if;
  select p.name || ' · ' || new.size || ' ' || new.color into v_label
  from public.products p where p.id = new.product_id;

  if tg_op = 'INSERT' then
    perform app_private.log_activity(new.store_id, 'variant.created', 'variant', new.id::text, v_label,
      jsonb_build_object('productId', new.product_id, 'stock', new.stock));
    return null;
  end if;

  -- Lo que mueve un pedido (apartar, entregar, cancelar) no es un ajuste manual.
  if new.stock is distinct from old.stock
     and coalesce(current_setting('app.stock_source', true), '') <> 'order' then
    perform app_private.log_activity(new.store_id, 'variant.stock_changed', 'variant', new.id::text, v_label,
      jsonb_build_object('productId', new.product_id, 'from', old.stock, 'to', new.stock));
  end if;

  if new.price_override is distinct from old.price_override then
    perform app_private.log_activity(new.store_id, 'variant.price_changed', 'variant', new.id::text, v_label,
      jsonb_build_object('productId', new.product_id, 'from', old.price_override, 'to', new.price_override));
  end if;

  if new.size is distinct from old.size or new.color is distinct from old.color then
    perform app_private.log_activity(new.store_id, 'variant.updated', 'variant', new.id::text, v_label,
      jsonb_build_object('productId', new.product_id, 'sizeFrom', old.size, 'colorFrom', old.color));
  end if;
  return null;
end;
$$;

create trigger variants_log_activity after insert or update on public.variants
  for each row execute function app_private.log_variant_change();

-- ----------------------------------------------------- Ajustes y catálogo

create function app_private.log_settings_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fields text[];
begin
  if new.catalog_enabled is distinct from old.catalog_enabled then
    perform app_private.log_activity(new.store_id,
      case when new.catalog_enabled then 'catalog.enabled' else 'catalog.disabled' end,
      'settings', new.store_id::text, new.slug, '{}'::jsonb);
  end if;
  if new.slug is distinct from old.slug then
    perform app_private.log_activity(new.store_id, 'catalog.link_changed', 'settings', new.store_id::text, new.slug,
      jsonb_build_object('from', old.slug, 'to', new.slug));
  end if;

  select coalesce(array_agg(f order by f), '{}') into v_fields
  from (values
    ('storeName', new.store_name is distinct from old.store_name),
    ('currency', new.currency is distinct from old.currency),
    ('locale', new.locale is distinct from old.locale),
    ('defaultDeliveryFee', new.default_delivery_fee is distinct from old.default_delivery_fee),
    ('whatsappTemplate', new.whatsapp_template is distinct from old.whatsapp_template),
    ('reservationDays', new.reservation_days is distinct from old.reservation_days),
    ('paymentInfo', new.payment_info is distinct from old.payment_info),
    ('whatsappPhone', new.whatsapp_phone is distinct from old.whatsapp_phone)
  ) as c(f, changed)
  where changed;
  if cardinality(v_fields) > 0 then
    perform app_private.log_activity(new.store_id, 'settings.updated', 'settings', new.store_id::text,
      new.store_name, jsonb_build_object('fields', to_jsonb(v_fields)));
  end if;
  return null;
end;
$$;

create trigger settings_log_activity after update on public.settings
  for each row execute function app_private.log_settings_change();

-- ---------------------------------------------------------------- Personal

create function app_private.log_member_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform app_private.log_activity(new.store_id, 'member.joined', 'member', new.user_id::text, new.email,
      jsonb_build_object('role', new.role));
  elsif tg_op = 'DELETE' then
    perform app_private.log_activity(old.store_id, 'member.removed', 'member', old.user_id::text, old.email,
      jsonb_build_object('role', old.role));
  else
    if new.role is distinct from old.role then
      perform app_private.log_activity(new.store_id, 'member.role_changed', 'member', new.user_id::text, new.email,
        jsonb_build_object('from', old.role, 'to', new.role));
    end if;
    if new.status is distinct from old.status then
      perform app_private.log_activity(new.store_id,
        case when new.status = 'suspended' then 'member.suspended' else 'member.reactivated' end,
        'member', new.user_id::text, new.email, '{}'::jsonb);
    end if;
  end if;
  return null;
end;
$$;

create trigger store_members_log_activity after insert or update or delete on public.store_members
  for each row execute function app_private.log_member_change();

create function app_private.log_invitation_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform app_private.log_activity(new.store_id, 'member.invited', 'invitation', new.id::text, new.email,
      jsonb_build_object('role', new.role));
  elsif new.status = 'revoked' and old.status <> 'revoked' then
    perform app_private.log_activity(new.store_id, 'invitation.revoked', 'invitation', new.id::text, new.email,
      jsonb_build_object('role', new.role));
  elsif new.status = 'pending' and new.role is distinct from old.role then
    perform app_private.log_activity(new.store_id, 'invitation.updated', 'invitation', new.id::text, new.email,
      jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  return null;
end;
$$;

create trigger store_invitations_log_activity after insert or update on public.store_invitations
  for each row execute function app_private.log_invitation_change();

-- ---------------------------------------- Stock de pedidos e importación
-- apply_stock: igual que 0003, con la marca "por pedido" para el historial.
-- import_catalog: igual que 0011, pero SECURITY DEFINER para anotar UNA entrada en el
-- historial (el esquema interno no es accesible para el cliente). Sigue siendo seguro sin
-- RLS: exige can_manage_catalog, fuerza store_id = p_store_id en cada fila, la llave
-- compuesta (store_id, product_id) impide colgar variantes de prendas de otra tienda y
-- `on conflict do nothing` nunca modifica filas existentes (tampoco de otra tienda).

create or replace function app_private.apply_stock(
  p_store_id uuid,
  p_items jsonb,
  p_sign integer
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_lines jsonb;
  v_short jsonb;
begin
  -- Una variante puede repetirse en el pedido: se agrupa.
  select coalesce(jsonb_agg(jsonb_build_object('variantId', g.vid, 'qty', g.qty) order by g.vid), '[]'::jsonb)
  into v_lines
  from (
    select (e ->> 'variantId')::uuid as vid, sum((e ->> 'qty')::integer) as qty
    from jsonb_array_elements(p_items) e
    group by 1
  ) g;

  -- Bloqueo en orden fijo (id) para evitar interbloqueos.
  perform 1
  from public.variants v
  where v.store_id = p_store_id
    and v.id in (select (e ->> 'variantId')::uuid from jsonb_array_elements(v_lines) e)
  order by v.id
  for update;

  if p_sign < 0 then
    select jsonb_agg(
      jsonb_build_object(
        'variantId', s.vid,
        'requested', s.qty,
        'available', coalesce(v.stock, 0)
      )
      order by s.vid
    )
    into v_short
    from (
      select (e ->> 'variantId')::uuid as vid, (e ->> 'qty')::integer as qty
      from jsonb_array_elements(v_lines) e
    ) s
    left join public.variants v
      on v.id = s.vid and v.store_id = p_store_id
    where coalesce(v.stock, 0) < s.qty;

    if v_short is not null then
      raise exception 'insufficient_stock'
        using detail = jsonb_build_object('shortages', v_short)::text;
    end if;
  end if;

  -- 11.2: este movimiento lo hace un pedido; el historial no lo registra como ajuste manual.
  perform set_config('app.stock_source', 'order', true);
  update public.variants v
  set stock = v.stock + p_sign * s.qty
  from (
    select (e ->> 'variantId')::uuid as vid, (e ->> 'qty')::integer as qty
    from jsonb_array_elements(v_lines) e
  ) s
  where v.id = s.vid and v.store_id = p_store_id;
  perform set_config('app.stock_source', '', true);
end;
$$;

create or replace function public.import_catalog(p_store_id uuid, p_products jsonb, p_variants jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_products integer;
  v_variants integer;
begin
  if auth.uid() is null or not public.can_manage_catalog(p_store_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_products is null or jsonb_typeof(p_products) <> 'array'
     or p_variants is null or jsonb_typeof(p_variants) <> 'array'
     or jsonb_array_length(p_variants) = 0
     or jsonb_array_length(p_products) > 2000 or jsonb_array_length(p_variants) > 2000 then
    raise exception 'invalid_input' using detail = 'Entre 1 y 2000 variantes por archivo';
  end if;

  -- 11.2: una sola entrada en el historial por importación (no una por fila).
  perform set_config('app.activity_bulk', 'import', true);

  with ins as (
    insert into public.products (id, store_id, name, category, price, wholesale_price, active)
    select r.id, p_store_id, r.name, r.category, r.price, r."wholesalePrice", coalesce(r.active, true)
    from jsonb_to_recordset(p_products) as r(
      id uuid, name text, category text, price bigint, "wholesalePrice" bigint, active boolean
    )
    on conflict do nothing
    returning 1
  )
  select count(*) into v_products from ins;

  with ins as (
    insert into public.variants (id, store_id, product_id, size, color, stock, price_override)
    select r.id, p_store_id, r."productId", r.size, r.color, r.stock, r."priceOverride"
    from jsonb_to_recordset(p_variants) as r(
      id uuid, "productId" uuid, size text, color text, stock integer, "priceOverride" bigint
    )
    on conflict do nothing
    returning 1
  )
  select count(*) into v_variants from ins;

  perform set_config('app.activity_bulk', '', true);
  perform app_private.log_activity(
    p_store_id, 'catalog.imported', 'catalog', null, null,
    jsonb_build_object('products', v_products, 'variants', v_variants)
  );

  return jsonb_build_object('products', v_products, 'variants', v_variants);
end;
$$;

-- ---------------------------------------------------------------- Permisos

revoke all on function app_private.log_activity(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function app_private.activity_bulk() from public, anon, authenticated;
revoke all on function app_private.log_product_change() from public, anon, authenticated;
revoke all on function app_private.log_variant_change() from public, anon, authenticated;
revoke all on function app_private.log_settings_change() from public, anon, authenticated;
revoke all on function app_private.log_member_change() from public, anon, authenticated;
revoke all on function app_private.log_invitation_change() from public, anon, authenticated;
revoke all on function app_private.apply_stock(uuid, jsonb, integer) from public, anon, authenticated;

-- ------------------------------------------------- Verificación (pegar aparte)
-- 1) select count(*) from public.activity_log;                      -> 0 (empieza vacío)
-- 2) Cambia el precio de una prenda en la app y luego:
--    select action, summary, actor_email, details from public.activity_log order by id desc limit 5;
--    -> product.price_changed con tu correo
-- 3) select has_table_privilege('authenticated', 'public.activity_log', 'INSERT, UPDATE, DELETE');
--    -> false
