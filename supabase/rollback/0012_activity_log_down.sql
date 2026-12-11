-- Revertir 0012_activity_log (SOLO si algo sale mal después de aplicarla en producción).
--
-- Quita los triggers que llenan el historial y devuelve apply_stock (0003) e import_catalog
-- (0011, SECURITY INVOKER) a como estaban. NO borra datos: la tabla activity_log y lo ya
-- anotado se quedan (la dueña los sigue pudiendo leer; nadie más escribe en ella). Si además
-- se quiere borrar la tabla, es un paso aparte y destructivo: drop table public.activity_log;
--
-- Este archivo NO es una migración (no está en supabase/migrations/): se pega a mano en el
-- SQL Editor solo si hace falta. Probado en PostgreSQL 16 (11.2).

begin;

drop trigger products_log_activity on public.products;
drop trigger variants_log_activity on public.variants;
drop trigger settings_log_activity on public.settings;
drop trigger store_members_log_activity on public.store_members;
drop trigger store_invitations_log_activity on public.store_invitations;
drop function app_private.log_product_change();
drop function app_private.log_variant_change();
drop function app_private.log_settings_change();
drop function app_private.log_member_change();
drop function app_private.log_invitation_change();

-- apply_stock como en 0003 (sin la marca "por pedido").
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

  update public.variants v
  set stock = v.stock + p_sign * s.qty
  from (
    select (e ->> 'variantId')::uuid as vid, (e ->> 'qty')::integer as qty
    from jsonb_array_elements(v_lines) e
  ) s
  where v.id = s.vid and v.store_id = p_store_id;
end;
$$;

-- import_catalog como en 0011 (invoker; sin entrada en el historial).
create or replace function public.import_catalog(p_store_id uuid, p_products jsonb, p_variants jsonb)
returns jsonb
language plpgsql
security invoker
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

  return jsonb_build_object('products', v_products, 'variants', v_variants);
end;
$$;

drop function app_private.activity_bulk();
drop function app_private.log_activity(uuid, text, text, text, text, jsonb);

commit;
