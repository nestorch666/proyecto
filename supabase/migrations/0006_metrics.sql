-- 0006_metrics · panel de Inicio calculado en la base (Etapa 2, tarea 8.7)
--
-- Replica `computeDashboard` de `src/domain/metrics.ts` (el mock es la especificación):
--   · salesToday      pedidos `delivered` cuyo `status_changed_at` cae HOY.
--   · reserved*       suma de `total` de los `reserved` y su saldo (total − pagado, ≥ 0).
--   · dueSoon         apartados con fecha límite a ≤ 2 días de calendario (incluye vencidos).
--   · topSizes        unidades por talla de pedidos creados hoy / en los últimos 7 días
--                     de calendario (hoy + 6 anteriores), de cualquier estado.
--   · lowStock        variantes de productos activos con stock ≤ 2 (incluye agotadas).
--
-- "Hoy" y los días de calendario se cuentan en la zona horaria de la TIENDA
-- (`stores.timezone`, o `p_tz` si se indica), nunca en la del dispositivo ni la del servidor.
--
-- Orden y límites (top 5 de tallas, urgencia, escasez) los aplica el cliente con las mismas
-- funciones que el mock (`rankSizes`, `sortDueSoon`, `sortLowStock`): el criterio de empate
-- usa `localeCompare("es", numeric)`, que Postgres no replica, y así hay una sola regla.
--
-- Es SECURITY INVOKER: corre con los permisos (y RLS) de quien llama; además exige ser
-- miembro de la tienda. Errores: forbidden (42501), invalid_input.

create function public.dashboard_metrics(p_store_id uuid, p_tz text default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tz text;
  v_today date;
  v_result jsonb;
begin
  if auth.uid() is null or not public.is_store_member(p_store_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select coalesce(p_tz, s.timezone) into v_tz
  from public.stores s
  where s.id = p_store_id;
  if v_tz is null
     or not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = v_tz) then
    raise exception 'invalid_input' using detail = 'Zona horaria inválida';
  end if;
  v_today := (now() at time zone v_tz)::date;

  select jsonb_build_object(
    'timezone', v_tz,
    'today', v_today,
    'salesToday', (
      select jsonb_build_object(
        'count', count(*),
        'amount', coalesce(sum(o.total), 0)
      )
      from public.orders o
      where o.store_id = p_store_id
        and o.status = 'delivered'
        and (o.status_changed_at at time zone v_tz)::date = v_today
    ),
    'reservedCount', (
      select count(*) from public.orders o
      where o.store_id = p_store_id and o.status = 'reserved'
    ),
    'reservedAmount', (
      select coalesce(sum(o.total), 0) from public.orders o
      where o.store_id = p_store_id and o.status = 'reserved'
    ),
    'receivable', (
      select coalesce(sum(greatest(0, o.total - o.paid_amount)), 0)
      from public.orders o
      where o.store_id = p_store_id and o.status = 'reserved'
    ),
    'dueSoon', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'orderId', d.id,
        'number', d.number,
        'customerId', d.customer_id,
        'dueDate', d.due_date,
        'days', d.days,
        'balance', d.balance
      )), '[]'::jsonb)
      from (
        select o.id, o.number, o.customer_id, o.due_date,
               ((o.due_date at time zone v_tz)::date - v_today) as days,
               greatest(0, o.total - o.paid_amount) as balance
        from public.orders o
        where o.store_id = p_store_id
          and o.status = 'reserved'
          and o.due_date is not null
      ) d
      where d.days <= 2
    ),
    'topSizes', jsonb_build_object(
      'today', (
        select coalesce(jsonb_agg(jsonb_build_object('size', t.size, 'count', t.n)), '[]'::jsonb)
        from (
          select i.size, sum(i.qty)::bigint as n
          from public.order_items i
          join public.orders o on o.id = i.order_id and o.store_id = i.store_id
          where o.store_id = p_store_id
            and (o.created_at at time zone v_tz)::date = v_today
          group by i.size
        ) t
      ),
      'week', (
        select coalesce(jsonb_agg(jsonb_build_object('size', t.size, 'count', t.n)), '[]'::jsonb)
        from (
          select i.size, sum(i.qty)::bigint as n
          from public.order_items i
          join public.orders o on o.id = i.order_id and o.store_id = i.store_id
          where o.store_id = p_store_id
            and (o.created_at at time zone v_tz)::date between v_today - 6 and v_today
          group by i.size
        ) t
      )
    ),
    'lowStock', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'variantId', v.id,
        'productId', p.id,
        'productName', p.name,
        'size', v.size,
        'color', v.color,
        'stock', v.stock
      )), '[]'::jsonb)
      from public.variants v
      join public.products p on p.id = v.product_id and p.store_id = v.store_id
      where v.store_id = p_store_id and p.active and v.stock <= 2
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.dashboard_metrics(uuid, text) from public, anon, authenticated;
grant execute on function public.dashboard_metrics(uuid, text) to authenticated, service_role;
