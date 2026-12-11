-- 0011_staff_access · personal autorizado: estados, invitaciones y permisos por rol
-- (Etapa 5, tarea 11.1)
--
-- Para pegar en el SQL Editor de Supabase DESPUÉS de 0010_member_roles.sql (ejecuta cada
-- archivo por separado). No borra datos: los miembros actuales quedan activos, con su rol.
--
-- Qué cambia:
--   · store_members: estado (active | suspended), correo, quién invitó y updated_at.
--     `is_store_member` e `is_store_owner` exigen estado activo: una persona suspendida
--     pierde el acceso a TODO (tablas, funciones, fotos) en su siguiente petición.
--   · store_invitations: la dueña registra un correo y un rol; la persona entra con su
--     código y `accept_invitation()` la vuelve miembro si su correo CONFIRMADO está invitado.
--   · Permisos por rol (matriz de PLAN.md, Etapa 5):
--       catálogo (prendas, variantes, fotos, import_catalog) → owner y catalog_manager
--       ajustes de la tienda (incluye catálogo público)     → solo owner
--       clientes, pedidos, métricas                         → cualquier miembro activo
--   · store_members ya NO se escribe directo desde el cliente: solo con las funciones de
--     abajo (solo la dueña; nunca sobre sí misma, sobre una dueña ni asignando owner).
--   · Siempre queda al menos una dueña activa: un trigger lo impide incluso desde el SQL
--     Editor (borrar el usuario de la última dueña en Auth también se bloquea).
--
-- Funciones nuevas (message = código de error; detail = texto):
--   public.invite_member(store_id, email, role)        -> uuid de la invitación
--   public.revoke_invitation(invitation_id)            -> uuid
--   public.set_member_role(store_id, user_id, role)    -> uuid del usuario
--   public.suspend_member(store_id, user_id)           -> uuid
--   public.reactivate_member(store_id, user_id)        -> uuid
--   public.remove_member(store_id, user_id)            -> uuid
--   public.accept_invitation()                         -> uuid de la tienda o null
--   public.my_access()                                 -> jsonb {status, storeId, storeName, role}
-- Errores: forbidden (42501), invalid_input, not_found, already_member, already_has_store,
--          cannot_change_self, cannot_change_owner, last_owner.

-- ------------------------------------------------------------------ Tipos

create type public.member_status as enum ('active', 'suspended');
create type public.invitation_status as enum ('pending', 'accepted', 'revoked');

-- ------------------------------------------------------ store_members (aditivo)

alter table public.store_members
  add column status public.member_status not null default 'active',
  -- Correo (en minúsculas) para mostrar el personal sin leer auth.users desde el cliente.
  add column email text check (email is null or email = lower(btrim(email))),
  add column invited_by uuid references auth.users (id) on delete set null,
  add column updated_at timestamptz not null default now();

-- Un rol por defecto seguro: solo create_store asigna owner (explícitamente).
alter table public.store_members alter column role set default 'seller';

update public.store_members m
set email = lower(btrim(u.email))
from auth.users u
where u.id = m.user_id and m.email is null and u.email is not null;

create index store_members_store_email_idx on public.store_members (store_id, email);

create trigger store_members_set_updated_at before update on public.store_members
  for each row execute function public.set_updated_at();

-- El correo se completa solo al entrar a una tienda (create_store, accept_invitation).
create function app_private.fill_member_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null then
    select lower(btrim(u.email)) into new.email from auth.users u where u.id = new.user_id;
  end if;
  return new;
end;
$$;

create trigger store_members_fill_email before insert on public.store_members
  for each row execute function app_private.fill_member_email();

-- Siempre al menos una dueña activa. Bloquea el DELETE/UPDATE que deje a una tienda sin
-- dueña activa (también desde el SQL Editor). Borrar la tienda completa sí se permite.
create function app_private.ensure_store_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role <> 'owner' or old.status <> 'active' then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.role = 'owner' and new.status = 'active'
     and new.store_id = old.store_id then
    return null;
  end if;
  -- Serializa cambios simultáneos sobre las dueñas de la misma tienda.
  perform 1 from public.stores s where s.id = old.store_id for update;
  if not found then
    return null; -- la tienda se está borrando (cascada)
  end if;
  if not exists (
    select 1 from public.store_members m
    where m.store_id = old.store_id and m.role = 'owner' and m.status = 'active'
  ) then
    raise exception 'last_owner'
      using errcode = 'P0001', detail = 'La tienda debe tener al menos una dueña activa';
  end if;
  return null;
end;
$$;

create trigger store_members_keep_owner after update or delete on public.store_members
  for each row execute function app_private.ensure_store_owner();

-- ------------------------------------------------------------ Invitaciones

create table public.store_invitations (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  email text not null check (
    email = lower(btrim(email))
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'
    and length(email) <= 254
  ),
  role public.member_role not null check (role <> 'owner'),
  status public.invitation_status not null default 'pending',
  invited_by uuid references auth.users (id) on delete set null,
  accepted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  accepted_at timestamptz,
  revoked_at timestamptz
);
-- Una sola invitación pendiente por correo y tienda.
create unique index store_invitations_pending_uq
  on public.store_invitations (store_id, email) where status = 'pending';
create index store_invitations_email_pending_idx
  on public.store_invitations (email) where status = 'pending';
create index store_invitations_store_created_idx
  on public.store_invitations (store_id, created_at desc);

create trigger store_invitations_set_updated_at before update on public.store_invitations
  for each row execute function public.set_updated_at();

alter table public.store_invitations enable row level security;

-- ------------------------------------------------------ Funciones auxiliares
-- Mismas firmas que 0002 (las políticas existentes las siguen usando) + estado activo.

create or replace function public.is_store_member(p_store_id uuid)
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
      and m.status = 'active'
  );
$$;

create or replace function public.is_store_owner(p_store_id uuid)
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
      and m.status = 'active'
  );
$$;

-- Dueña o administradora de catálogo, activa.
create function public.can_manage_catalog(p_store_id uuid)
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
      and m.role in ('owner', 'catalog_manager')
      and m.status = 'active'
  );
$$;

-- Fotos: escribir (y listar) en la carpeta de la tienda exige administrar el catálogo.
-- La lectura pública por URL no cambia (el bucket sigue público).
create or replace function public.can_write_store_photo(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (storage.foldername(p_object_name))[1]
         ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.can_manage_catalog(((storage.foldername(p_object_name))[1])::uuid)
    else false
  end
$$;

-- ------------------------------------------------------------- Privilegios

-- store_members: sin escritura directa (solo las funciones de abajo).
revoke insert, update, delete on table public.store_members from authenticated;
-- Invitaciones: solo lectura (la dueña, por RLS); se escriben con funciones.
revoke all on table public.store_invitations from anon, authenticated;
grant select on table public.store_invitations to authenticated;

-- ---------------------------------------------------------------- Políticas

-- store_members: cada persona ve su propia membresía; la dueña ve a todo su personal.
drop policy store_members_select_member on public.store_members;
drop policy store_members_insert_owner on public.store_members;
drop policy store_members_update_owner on public.store_members;
drop policy store_members_delete_owner on public.store_members;
create policy store_members_select_self_or_owner on public.store_members
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_store_owner(store_id));

create policy store_invitations_select_owner on public.store_invitations
  for select to authenticated
  using (public.is_store_owner(store_id));

-- Ajustes: solo la dueña.
drop policy settings_update_member on public.settings;
create policy settings_update_owner on public.settings
  for update to authenticated
  using (public.is_store_owner(store_id))
  with check (public.is_store_owner(store_id));

-- Catálogo: dueña y administradora de catálogo (todas pueden LEER).
drop policy products_insert_member on public.products;
drop policy products_update_member on public.products;
create policy products_insert_catalog on public.products
  for insert to authenticated
  with check (public.can_manage_catalog(store_id));
create policy products_update_catalog on public.products
  for update to authenticated
  using (public.can_manage_catalog(store_id))
  with check (public.can_manage_catalog(store_id));

drop policy variants_insert_member on public.variants;
drop policy variants_update_member on public.variants;
create policy variants_insert_catalog on public.variants
  for insert to authenticated
  with check (public.can_manage_catalog(store_id));
create policy variants_update_catalog on public.variants
  for update to authenticated
  using (public.can_manage_catalog(store_id))
  with check (public.can_manage_catalog(store_id));

-- ------------------------------------------------- Importación de catálogo
-- Igual que 0007, pero exige administrar el catálogo (antes: cualquier miembro).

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

-- -------------------------------------------------- Gestión del personal

-- Validaciones comunes: quien llama es dueña activa de la tienda y el objetivo es otra
-- persona de esa tienda que no es dueña. Devuelve el rol actual del objetivo.
create function app_private.check_member_target(p_store_id uuid, p_user_id uuid)
returns public.member_role
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.member_role;
begin
  if auth.uid() is null or p_store_id is null or not public.is_store_owner(p_store_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'invalid_input' using detail = 'Falta la persona';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'cannot_change_self' using detail = 'No puedes cambiar tu propio acceso';
  end if;
  select m.role into v_role
  from public.store_members m
  where m.store_id = p_store_id and m.user_id = p_user_id
  for update;
  if not found then
    raise exception 'not_found' using detail = 'member';
  end if;
  if v_role = 'owner' then
    raise exception 'cannot_change_owner' using detail = 'El acceso de una dueña no se cambia desde aquí';
  end if;
  return v_role;
end;
$$;

create function public.invite_member(p_store_id uuid, p_email text, p_role public.member_role)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
begin
  if auth.uid() is null or p_store_id is null or not public.is_store_owner(p_store_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then
    raise exception 'invalid_input' using detail = 'Correo inválido';
  end if;
  if p_role is null or p_role not in ('catalog_manager', 'seller') then
    raise exception 'invalid_input' using detail = 'Rol no permitido';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_store_id::text || '/' || v_email, 0));
  if exists (
    select 1 from public.store_members m
    where m.store_id = p_store_id and m.email = v_email
  ) then
    raise exception 'already_member' using detail = 'Ese correo ya es parte de la tienda';
  end if;

  -- Invitar de nuevo un correo pendiente actualiza su rol (no duplica).
  update public.store_invitations i
  set role = p_role, invited_by = auth.uid()
  where i.store_id = p_store_id and i.email = v_email and i.status = 'pending'
  returning i.id into v_id;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.store_invitations (store_id, email, role, invited_by)
  values (p_store_id, v_email, p_role, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create function public.revoke_invitation(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.store_invitations;
begin
  select * into v_inv from public.store_invitations i where i.id = p_invitation_id for update;
  if auth.uid() is null or v_inv.id is null or not public.is_store_owner(v_inv.store_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_inv.status = 'accepted' then
    raise exception 'invalid_input' using detail = 'La invitación ya fue aceptada';
  end if;
  if v_inv.status = 'pending' then
    update public.store_invitations
    set status = 'revoked', revoked_at = now()
    where id = v_inv.id;
  end if;
  return v_inv.id;
end;
$$;

create function public.set_member_role(p_store_id uuid, p_user_id uuid, p_role public.member_role)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.check_member_target(p_store_id, p_user_id);
  if p_role is null or p_role not in ('catalog_manager', 'seller') then
    raise exception 'invalid_input' using detail = 'Rol no permitido';
  end if;
  update public.store_members
  set role = p_role
  where store_id = p_store_id and user_id = p_user_id;
  return p_user_id;
end;
$$;

create function public.suspend_member(p_store_id uuid, p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.check_member_target(p_store_id, p_user_id);
  update public.store_members
  set status = 'suspended'
  where store_id = p_store_id and user_id = p_user_id and status <> 'suspended';
  return p_user_id;
end;
$$;

create function public.reactivate_member(p_store_id uuid, p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.check_member_target(p_store_id, p_user_id);
  update public.store_members
  set status = 'active'
  where store_id = p_store_id and user_id = p_user_id and status <> 'active';
  return p_user_id;
end;
$$;

create function public.remove_member(p_store_id uuid, p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app_private.check_member_target(p_store_id, p_user_id);
  delete from public.store_members where store_id = p_store_id and user_id = p_user_id;
  return p_user_id;
end;
$$;

-- --------------------------------------------- Entrar con una invitación

-- La persona con sesión acepta la invitación pendiente de SU correo confirmado (el que
-- verificó con el código; nunca un correo enviado por el navegador). Devuelve la tienda,
-- o null si no hay invitación. Una persona = una tienda: si ya pertenece a otra, falla.
create function public.accept_invitation()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_inv public.store_invitations;
begin
  if v_user is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select lower(btrim(u.email)) into v_email
  from auth.users u
  where u.id = v_user and u.email_confirmed_at is not null;
  if v_email is null then
    return null;
  end if;

  -- Mismo candado que create_store: no se cruza con un alta de tienda simultánea.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  select * into v_inv
  from public.store_invitations i
  where i.email = v_email and i.status = 'pending'
  order by i.created_at desc
  limit 1
  for update;
  if v_inv.id is null then
    return null;
  end if;

  if exists (select 1 from public.store_members m where m.user_id = v_user) then
    if not exists (
      select 1 from public.store_members m
      where m.user_id = v_user and m.store_id = v_inv.store_id
    ) then
      raise exception 'already_has_store' using detail = 'Esta cuenta ya pertenece a otra tienda';
    end if;
  else
    insert into public.store_members (store_id, user_id, role, status, email, invited_by)
    values (v_inv.store_id, v_user, v_inv.role, 'active', v_email, v_inv.invited_by);
  end if;

  update public.store_invitations
  set status = 'accepted', accepted_at = now(), accepted_by = v_user
  where id = v_inv.id;
  return v_inv.store_id;
end;
$$;

-- Estado de acceso de la persona con sesión (para que la app muestre la pantalla correcta):
--   {status: 'active' | 'suspended', storeId, storeName, role}
--   {status: 'invited', storeName, role}   tiene una invitación pendiente por aceptar
--   {status: 'none'}                        sin tienda ni invitación (puede crear la suya)
create function public.my_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_row record;
begin
  if v_user is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select m.store_id, m.role, m.status, s.store_name into v_row
  from public.store_members m
  join public.settings s on s.store_id = m.store_id
  where m.user_id = v_user
  order by m.created_at
  limit 1;
  if found then
    return jsonb_build_object(
      'status', v_row.status, 'storeId', v_row.store_id,
      'storeName', v_row.store_name, 'role', v_row.role
    );
  end if;

  select i.role, s.store_name into v_row
  from public.store_invitations i
  join auth.users u on u.id = v_user and u.email_confirmed_at is not null
  join public.settings s on s.store_id = i.store_id
  where i.email = lower(btrim(u.email)) and i.status = 'pending'
  order by i.created_at desc
  limit 1;
  if found then
    return jsonb_build_object('status', 'invited', 'storeName', v_row.store_name, 'role', v_row.role);
  end if;

  return jsonb_build_object('status', 'none');
end;
$$;

-- ---------------------------------------------------------------- Permisos
-- `revoke ... from public` quita el EXECUTE que Postgres da por defecto a todos.

revoke all on function app_private.fill_member_email() from public, anon, authenticated;
revoke all on function app_private.ensure_store_owner() from public, anon, authenticated;
revoke all on function app_private.check_member_target(uuid, uuid) from public, anon, authenticated;

revoke all on function public.can_manage_catalog(uuid) from public, anon, authenticated;
revoke all on function public.invite_member(uuid, text, public.member_role) from public, anon, authenticated;
revoke all on function public.revoke_invitation(uuid) from public, anon, authenticated;
revoke all on function public.set_member_role(uuid, uuid, public.member_role) from public, anon, authenticated;
revoke all on function public.suspend_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.reactivate_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.remove_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.accept_invitation() from public, anon, authenticated;
revoke all on function public.my_access() from public, anon, authenticated;

-- Las políticas llaman a can_manage_catalog como el usuario: necesita EXECUTE.
grant execute on function public.can_manage_catalog(uuid) to authenticated, service_role;
grant execute on function public.invite_member(uuid, text, public.member_role) to authenticated, service_role;
grant execute on function public.revoke_invitation(uuid) to authenticated, service_role;
grant execute on function public.set_member_role(uuid, uuid, public.member_role) to authenticated, service_role;
grant execute on function public.suspend_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.reactivate_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.remove_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.accept_invitation() to authenticated, service_role;
grant execute on function public.my_access() to authenticated, service_role;

-- ------------------------------------------------- Verificación (pegar aparte)
-- 1) select unnest(enum_range(null::public.member_role));          -> owner, seller, catalog_manager
-- 2) select role, status, email from public.store_members;         -> todas active y con correo
-- 3) select s.id from public.stores s where not exists (select 1 from public.store_members m
--      where m.store_id = s.id and m.role = 'owner' and m.status = 'active');   -> 0 filas
-- 4) select routine_name from information_schema.routine_privileges
--      where grantee = 'anon' and routine_schema = 'public' and privilege_type = 'EXECUTE';
--      -> EXACTAMENTE public_catalog y submit_catalog_request
-- 5) select has_table_privilege('authenticated', 'public.store_members', 'INSERT, UPDATE, DELETE');
--      -> false

