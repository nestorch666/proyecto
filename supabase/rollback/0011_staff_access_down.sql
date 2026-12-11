-- Revertir 0011_staff_access (SOLO si algo sale mal después de aplicarla en producción).
--
-- Vuelve los permisos a como estaban con 0002/0005/0007: cualquier miembro edita catálogo y
-- ajustes, y la dueña administra store_members directamente. NO borra datos: las columnas
-- nuevas de store_members y la tabla store_invitations se quedan (sin uso). El valor
-- 'catalog_manager' del enum (0010) tampoco se puede quitar; no molesta.
--
-- Ojo: tras revertir, una persona suspendida (status = 'suspended') vuelve a tener acceso.
-- Si hay alguna, quítala antes: delete from public.store_members where status = 'suspended';
--
-- Este archivo NO es una migración (no está en supabase/migrations/): se pega a mano en el
-- SQL Editor solo si hace falta. Probado en PostgreSQL 16 (11.1).

begin;

-- Funciones del personal.
drop function public.invite_member(uuid, text, public.member_role);
drop function public.revoke_invitation(uuid);
drop function public.set_member_role(uuid, uuid, public.member_role);
drop function public.suspend_member(uuid, uuid);
drop function public.reactivate_member(uuid, uuid);
drop function public.remove_member(uuid, uuid);
drop function public.accept_invitation();
drop function public.my_access();
drop function app_private.check_member_target(uuid, uuid);
drop trigger store_members_keep_owner on public.store_members;
drop function app_private.ensure_store_owner();

-- Ayudantes como en 0002 (sin estado).
create or replace function public.is_store_member(p_store_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.store_members m
    where m.store_id = p_store_id and m.user_id = (select auth.uid())
  );
$$;
create or replace function public.is_store_owner(p_store_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.store_members m
    where m.store_id = p_store_id and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

-- Fotos como en 0005 (cualquier miembro).
create or replace function public.can_write_store_photo(p_object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when (storage.foldername(p_object_name))[1]
         ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.is_store_member(((storage.foldername(p_object_name))[1])::uuid)
    else false
  end
$$;

-- Importación de catálogo como en 0007 (cualquier miembro).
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

-- Políticas como en 0002.
drop policy store_members_select_self_or_owner on public.store_members;
create policy store_members_select_member on public.store_members
  for select to authenticated using (public.is_store_member(store_id));
create policy store_members_insert_owner on public.store_members
  for insert to authenticated with check (public.is_store_owner(store_id));
create policy store_members_update_owner on public.store_members
  for update to authenticated
  using (public.is_store_owner(store_id)) with check (public.is_store_owner(store_id));
create policy store_members_delete_owner on public.store_members
  for delete to authenticated using (public.is_store_owner(store_id));

drop policy settings_update_owner on public.settings;
create policy settings_update_member on public.settings
  for update to authenticated
  using (public.is_store_member(store_id)) with check (public.is_store_member(store_id));

drop policy products_insert_catalog on public.products;
drop policy products_update_catalog on public.products;
create policy products_insert_member on public.products
  for insert to authenticated with check (public.is_store_member(store_id));
create policy products_update_member on public.products
  for update to authenticated
  using (public.is_store_member(store_id)) with check (public.is_store_member(store_id));

drop policy variants_insert_catalog on public.variants;
drop policy variants_update_catalog on public.variants;
create policy variants_insert_member on public.variants
  for insert to authenticated with check (public.is_store_member(store_id));
create policy variants_update_member on public.variants
  for update to authenticated
  using (public.is_store_member(store_id)) with check (public.is_store_member(store_id));

drop function public.can_manage_catalog(uuid);

-- Privilegios como en 0002.
grant insert, delete on table public.store_members to authenticated;
grant update (role) on public.store_members to authenticated;
revoke all on table public.store_invitations from authenticated;
-- La tabla y sus filas se quedan, sin acceso desde la app (RLS activa y sin políticas).
drop policy store_invitations_select_owner on public.store_invitations;
alter table public.store_members alter column role set default 'owner';

commit;
