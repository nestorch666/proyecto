-- 0004_onboarding · alta de tienda en el primer ingreso (Etapa 2, tarea 8.3)
--
-- 0002 no permite que un cliente inserte en `stores`, `settings` ni en
-- `store_members` (nadie puede asignarse a una tienda ajena). La única vía para
-- tener tienda es esta función: crea tienda + ajustes + membresía `owner` en una
-- sola transacción, para el usuario autenticado que la llama.
--
-- Una persona = una tienda (por ahora): si ya es miembro de alguna, falla con
-- `already_has_store`. Invitar vendedoras llegará más adelante.
--
-- Errores (message = código): forbidden (42501), already_has_store, invalid_input.

create function public.create_store(
  p_name text,
  p_currency text default 'NIO',
  p_locale text default 'es-NI',
  p_timezone text default 'America/Managua'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_store uuid;
begin
  if v_user is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if length(v_name) = 0 or length(v_name) > 80 then
    raise exception 'invalid_input' using detail = 'Nombre de tienda inválido';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_input' using detail = 'Moneda inválida';
  end if;
  if p_locale is null or length(p_locale) < 2 then
    raise exception 'invalid_input' using detail = 'Idioma inválido';
  end if;
  if p_timezone is null
     or not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p_timezone) then
    raise exception 'invalid_input' using detail = 'Zona horaria inválida';
  end if;

  -- Evita dos altas simultáneas de la misma persona (doble toque).
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  if exists (select 1 from public.store_members m where m.user_id = v_user) then
    raise exception 'already_has_store';
  end if;

  insert into public.stores (timezone) values (p_timezone) returning id into v_store;
  insert into public.settings (store_id, store_name, currency, locale)
  values (v_store, v_name, p_currency, p_locale);
  insert into public.store_members (store_id, user_id, role)
  values (v_store, v_user, 'owner');

  return v_store;
end;
$$;

revoke all on function public.create_store(text, text, text, text) from public, anon, authenticated;
grant execute on function public.create_store(text, text, text, text) to authenticated, service_role;
