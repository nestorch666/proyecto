-- 0002_rls · seguridad por membresía de tienda (Etapa 2, tarea 8.2a)
--
-- Modelo:
--   · Una persona pertenece a una o más tiendas (store_members). Solo ve y opera los
--     datos de SUS tiendas; el rol `anon` (sin sesión) no accede a nada.
--   · `owner` y `seller` operan igual el negocio; solo `owner` gestiona miembros y la
--     zona horaria de la tienda.
--   · Defensa en dos capas: (1) privilegios mínimos por tabla/columna (GRANT) y
--     (2) políticas RLS por membresía. Lo que no está concedido NO se puede hacer,
--     aunque una política lo permitiera.
--   · Pedidos, líneas y pagos son SOLO LECTURA para el cliente: se escriben únicamente
--     con las funciones atómicas de 0003_rpc.sql (SECURITY DEFINER, 8.2b), que son las
--     que mueven stock, calculan totales y emiten el número de pedido.
--   · Crear la tienda y su primer miembro también irá por una función (onboarding, 8.3).
--   · No hay DELETE para el cliente (el contrato de repositorios no borra nada).

-- ------------------------------------------------------------ Funciones auxiliares
-- SECURITY DEFINER para leer store_members sin pasar por su propia RLS (evita recursión).

create function public.is_store_member(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.store_members m
    where m.store_id = p_store_id
      and m.user_id = (select auth.uid())
  );
$$;

create function public.is_store_owner(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.store_members m
    where m.store_id = p_store_id
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
  );
$$;

revoke all on function public.is_store_member(uuid) from public, anon, authenticated;
revoke all on function public.is_store_owner(uuid) from public, anon, authenticated;
grant execute on function public.is_store_member(uuid) to authenticated, service_role;
grant execute on function public.is_store_owner(uuid) to authenticated, service_role;

-- ------------------------------------------------------------------ Privilegios
-- Punto de partida: nada. Las tablas nuevas tampoco heredan permisos de Supabase.

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;

revoke all on table
  public.stores, public.store_members, public.settings, public.products,
  public.variants, public.customers, public.orders, public.order_items,
  public.payments
from anon, authenticated;

-- Lectura: todas las tablas (filtradas por RLS a las tiendas del usuario).
grant select on table
  public.stores, public.store_members, public.settings, public.products,
  public.variants, public.customers, public.orders, public.order_items,
  public.payments
to authenticated;

-- Catálogo y clientes: alta y edición (sin cambiar store_id ni id).
grant insert on table public.products, public.variants, public.customers to authenticated;
grant update (name, category, photo_url, price, wholesale_price, active)
  on public.products to authenticated;
-- El stock se ajusta a mano desde el catálogo (ProductsRepo.updateStock); el que
-- generan los pedidos lo mueven las funciones de 8.2b.
grant update (size, color, stock, price_override) on public.variants to authenticated;
grant update (name, phone, usual_size, tags, notes) on public.customers to authenticated;

-- Ajustes: solo edición (la fila nace en el onboarding).
grant update (
  store_name, currency, locale, default_delivery_fee,
  whatsapp_template, reservation_days, payment_info
) on public.settings to authenticated;

-- Tienda: solo la zona horaria; `last_order_number` solo lo mueve la RPC de pedidos.
grant update (timezone) on public.stores to authenticated;

-- Miembros: el dueño agrega, cambia el rol y quita.
grant insert, delete on table public.store_members to authenticated;
grant update (role) on public.store_members to authenticated;

-- ---------------------------------------------------------------------- Políticas

-- stores
create policy stores_select_member on public.stores
  for select to authenticated
  using (public.is_store_member(id));
create policy stores_update_owner on public.stores
  for update to authenticated
  using (public.is_store_owner(id))
  with check (public.is_store_owner(id));

-- store_members: cualquiera de la tienda ve a sus compañeros; el dueño administra.
create policy store_members_select_member on public.store_members
  for select to authenticated
  using (public.is_store_member(store_id));
create policy store_members_insert_owner on public.store_members
  for insert to authenticated
  with check (public.is_store_owner(store_id));
create policy store_members_update_owner on public.store_members
  for update to authenticated
  using (public.is_store_owner(store_id))
  with check (public.is_store_owner(store_id));
create policy store_members_delete_owner on public.store_members
  for delete to authenticated
  using (public.is_store_owner(store_id));

-- settings
create policy settings_select_member on public.settings
  for select to authenticated
  using (public.is_store_member(store_id));
create policy settings_update_member on public.settings
  for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

-- products
create policy products_select_member on public.products
  for select to authenticated
  using (public.is_store_member(store_id));
create policy products_insert_member on public.products
  for insert to authenticated
  with check (public.is_store_member(store_id));
create policy products_update_member on public.products
  for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

-- variants
create policy variants_select_member on public.variants
  for select to authenticated
  using (public.is_store_member(store_id));
create policy variants_insert_member on public.variants
  for insert to authenticated
  with check (public.is_store_member(store_id));
create policy variants_update_member on public.variants
  for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

-- customers
create policy customers_select_member on public.customers
  for select to authenticated
  using (public.is_store_member(store_id));
create policy customers_insert_member on public.customers
  for insert to authenticated
  with check (public.is_store_member(store_id));
create policy customers_update_member on public.customers
  for update to authenticated
  using (public.is_store_member(store_id))
  with check (public.is_store_member(store_id));

-- orders, order_items, payments: solo lectura (se escriben con las RPC de 8.2b).
create policy orders_select_member on public.orders
  for select to authenticated
  using (public.is_store_member(store_id));
create policy order_items_select_member on public.order_items
  for select to authenticated
  using (public.is_store_member(store_id));
create policy payments_select_member on public.payments
  for select to authenticated
  using (public.is_store_member(store_id));
