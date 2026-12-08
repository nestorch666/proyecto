-- 0007_import · importación inicial por CSV (Etapa 2, tarea 8.8)
--
-- El cliente valida el CSV, decide qué filas son duplicadas (reglas puras de
-- `features/settings/logic.ts`, iguales que en el mock) y envía SOLO lo que hay que crear.
-- Estas funciones lo insertan en UNA transacción: o entra todo el archivo o no entra nada
-- (cualquier fila que viole una restricción revierte el lote completo).
--
-- Son SECURITY INVOKER: se ejecutan con los permisos y la RLS de quien llama, además de exigir
-- ser miembro de la tienda. `on conflict do nothing` hace el reintento idempotente (mismos ids,
-- mismo teléfono o misma talla+color en el producto) y protege de una carrera con otra persona.
-- Errores: forbidden (42501), invalid_input (lote vacío o de más de 2000 filas).

create function public.import_customers(p_store_id uuid, p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_created integer;
begin
  if auth.uid() is null or not public.is_store_member(p_store_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array'
     or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 2000 then
    raise exception 'invalid_input' using detail = 'Entre 1 y 2000 clientes por archivo';
  end if;

  with ins as (
    insert into public.customers (id, store_id, name, phone, usual_size, tags, notes)
    select r.id, p_store_id, r.name, r.phone, r."usualSize",
           coalesce(r.tags, '{}'::text[]), r.notes
    from jsonb_to_recordset(p_rows) as r(
      id uuid, name text, phone text, "usualSize" text, tags text[], notes text
    )
    on conflict do nothing
    returning 1
  )
  select count(*) into v_created from ins;

  return jsonb_build_object('created', v_created);
end;
$$;

create function public.import_catalog(p_store_id uuid, p_products jsonb, p_variants jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_products integer;
  v_variants integer;
begin
  if auth.uid() is null or not public.is_store_member(p_store_id) then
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

revoke all on function public.import_customers(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.import_catalog(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.import_customers(uuid, jsonb) to authenticated, service_role;
grant execute on function public.import_catalog(uuid, jsonb, jsonb) to authenticated, service_role;
