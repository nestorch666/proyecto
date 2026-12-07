-- 0003_rpc · funciones atómicas del embudo (Etapa 2, tarea 8.2b)
--
-- Los clientes NO escriben pedidos, ítems ni pagos (0002_rls.sql): lo hacen solo
-- estas funciones SECURITY DEFINER, que replican las reglas del mock
-- (`src/data/mock/memoryRepos.ts`, `domain/pricing.ts`, `domain/orderStatus.ts`).
--
--   public.create_order(store, input jsonb)      -> order id
--   public.update_order(order, input jsonb)      -> order id
--   public.transition_order(order, to)           -> order id
--   public.add_payment(order, amount, method)    -> order id
--
-- `input` tiene la forma de `CreateOrderInput`:
--   { customerId?, channel, items: [{variantId, qty}], deliveryFee?,
--     discount?: {type: 'amount'|'percent', value}, status?, dueDate?,
--     initialPayment?: {amount, method} }
--
-- Errores (message = código; detail = JSON o texto):
--   insufficient_stock  detail {"shortages":[{variantId,requested,available}]}
--   invalid_transition  detail {"from","to"}
--   invalid_payment     detail texto legible
--   invalid_input       detail texto
--   not_found           detail entidad ('order','customer','variant')
--   forbidden (42501)   usuario sin membresía en la tienda
--
-- Concurrencia: toda función corre en una transacción; se bloquea primero el
-- pedido (si existe), luego las variantes en orden de id, y al final la fila de
-- la tienda para el correlativo. Nadie toma esos bloqueos en otro orden, así que
-- no hay interbloqueos y, si dos personas apartan la última unidad, la segunda
-- espera y falla con insufficient_stock sin cambios parciales.

create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

-- Mínimo de prendas para precio mayorista (igual que DEFAULT_WHOLESALE_MIN_QTY).
create function app_private.wholesale_min_qty()
returns integer
language sql
immutable
set search_path = ''
as $$ select 3 $$;

-- Mismas transiciones que `domain/orderStatus.ts`.
create function app_private.can_transition(
  p_from public.order_status,
  p_to public.order_status
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_from
    when 'inquiry' then p_to in ('quoted', 'reserved', 'delivered', 'cancelled')
    when 'quoted' then p_to in ('reserved', 'delivered', 'cancelled')
    when 'reserved' then p_to in ('delivered', 'cancelled')
    else false
  end
$$;

-- Líneas con precio resuelto: priceOverride > mayorista (si aplica y existe) > base.
create function app_private.priced_lines(
  p_store_id uuid,
  p_items jsonb,
  p_wholesale boolean
)
returns table (
  "position" integer,
  variant_id uuid,
  product_name text,
  size text,
  color text,
  unit_price bigint,
  qty integer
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
    case
      when v.price_override is not null then v.price_override
      when p_wholesale and p.wholesale_price is not null then p.wholesale_price
      else p.price
    end,
    (l.value ->> 'qty')::integer
  from jsonb_array_elements(p_items) with ordinality as l (value, ord)
  join public.variants v
    on v.id = (l.value ->> 'variantId')::uuid and v.store_id = p_store_id
  join public.products p
    on p.id = v.product_id and p.store_id = p_store_id
  order by l.ord
$$;

-- Suma (p_sign = 1) o descuenta (p_sign = -1) stock; bloquea variantes en orden de id.
-- p_items: [{variantId, qty}]. Con p_sign = -1 falla si alguna no alcanza.
create function app_private.apply_stock(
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

-- Crea (p_existing_id null) o reemplaza una consulta/cotización. Equivale a `placeOrder` del mock.
create function app_private.place_order(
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
     or (p_input ->> 'channel') not in ('whatsapp', 'instagram', 'facebook', 'tienda') then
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

-- ------------------------------------------------------------ API pública

create function public.create_order(p_store_id uuid, p_input jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_store_member(p_store_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return app_private.place_order(p_store_id, p_input, null);
end;
$$;

create function public.update_order(p_order_id uuid, p_input jsonb)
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
  return app_private.place_order(v_store, p_input, p_order_id);
end;
$$;

create function public.transition_order(
  p_order_id uuid,
  p_to public.order_status
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store uuid;
  v_order public.orders;
  v_items jsonb;
  v_days integer;
begin
  select o.store_id into v_store from public.orders o where o.id = p_order_id;
  if auth.uid() is null or v_store is null or not public.is_store_member(v_store) then
    raise exception 'not_found' using detail = 'order';
  end if;

  -- Primero el pedido, luego las variantes (orden fijo).
  select * into v_order from public.orders where id = p_order_id for update;

  if not app_private.can_transition(v_order.status, p_to) then
    raise exception 'invalid_transition'
      using detail = jsonb_build_object('from', v_order.status, 'to', p_to)::text;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('variantId', i.variant_id, 'qty', i.qty)), '[]'::jsonb)
  into v_items
  from public.order_items i
  where i.order_id = p_order_id;

  if p_to = 'reserved' or (p_to = 'delivered' and v_order.status <> 'reserved') then
    perform app_private.apply_stock(v_store, v_items, -1);
  elsif v_order.status = 'reserved' and p_to = 'cancelled' then
    perform app_private.apply_stock(v_store, v_items, 1);
  end if;

  if p_to = 'reserved' then
    select s.reservation_days into v_days
    from public.settings s where s.store_id = v_store;
  end if;

  update public.orders
  set status = p_to,
      status_changed_at = now(),
      due_date = case
        when p_to = 'reserved' then now() + make_interval(days => coalesce(v_days, 7))
        else due_date
      end
  where id = p_order_id;

  return p_order_id;
end;
$$;

create function public.add_payment(
  p_order_id uuid,
  p_amount bigint,
  p_method public.payment_method
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store uuid;
  v_order public.orders;
begin
  select o.store_id into v_store from public.orders o where o.id = p_order_id;
  if auth.uid() is null or v_store is null or not public.is_store_member(v_store) then
    raise exception 'not_found' using detail = 'order';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;

  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_payment' using detail = 'El abono debe ser mayor a 0';
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'invalid_payment' using detail = 'El pedido está cancelado';
  end if;
  if p_amount > v_order.total - v_order.paid_amount then
    raise exception 'invalid_payment' using detail = 'El abono supera el saldo';
  end if;

  insert into public.payments (store_id, order_id, amount, method)
  values (v_store, p_order_id, p_amount, p_method);
  update public.orders
  set paid_amount = paid_amount + p_amount
  where id = p_order_id;

  return p_order_id;
end;
$$;

-- ----------------------------------------------------------------- Permisos
-- Solo usuarios autenticados llaman a la API; los helpers son internos.

revoke all on function app_private.wholesale_min_qty() from public, anon, authenticated;
revoke all on function app_private.can_transition(public.order_status, public.order_status) from public, anon, authenticated;
revoke all on function app_private.priced_lines(uuid, jsonb, boolean) from public, anon, authenticated;
revoke all on function app_private.apply_stock(uuid, jsonb, integer) from public, anon, authenticated;
revoke all on function app_private.place_order(uuid, jsonb, uuid) from public, anon, authenticated;

revoke all on function public.create_order(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.update_order(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.transition_order(uuid, public.order_status) from public, anon, authenticated;
revoke all on function public.add_payment(uuid, bigint, public.payment_method) from public, anon, authenticated;

grant execute on function public.create_order(uuid, jsonb) to authenticated, service_role;
grant execute on function public.update_order(uuid, jsonb) to authenticated, service_role;
grant execute on function public.transition_order(uuid, public.order_status) to authenticated, service_role;
grant execute on function public.add_payment(uuid, bigint, public.payment_method) to authenticated, service_role;
