-- Pruebas (pgTAP) · 8.3: alta de tienda con create_store, ejecutadas COMO usuarios.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'a@test.dev'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'b@test.dev'),
  ('cccccccc-0000-0000-0000-00000000000c', 'authenticated', 'authenticated', 'c@test.dev');

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.reset_role() returns void language plpgsql as $$
begin execute 'reset role'; end $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
declare v_msg text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_msg = message_text;
  return v_msg;
end $$;
grant execute on all functions in schema pg_temp to public;

-- Usuario nuevo (sin tienda): no ve nada y puede crear la suya.
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.store_members), 0, 'usuario nuevo: sin membresías');
select lives_ok($$ select public.create_store('  Moda Lupe  ', 'USD', 'es-NI', 'America/Managua') $$, 'crea su tienda');
select is((select count(*)::int from public.store_members where role = 'owner' and user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 1, 'queda como owner');
select is((select store_name from public.settings), 'Moda Lupe', 'ajustes con el nombre recortado');
select is((select currency::text from public.settings), 'USD', 'moneda elegida');
select is((select timezone from public.stores), 'America/Managua', 'zona horaria guardada');
select is((select last_order_number from public.stores), 0, 'correlativo en 0');

-- Una sola tienda por persona.
select is(pg_temp.err($$ select public.create_store('Otra') $$), 'already_has_store', 'no crea una segunda tienda');
select is((select count(*)::int from public.stores), 1, 'sigue habiendo una sola tienda visible');

-- Otra persona no ve la tienda ajena y crea la suya, con valores por defecto.
select pg_temp.reset_role();
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.stores), 0, 'B no ve la tienda de A');
select lives_ok($$ select public.create_store('Tienda B') $$, 'B crea su tienda con valores por defecto');
select is((select currency::text from public.settings), 'NIO', 'moneda por defecto NIO');
select is((select count(*)::int from public.settings), 1, 'B solo ve sus propios ajustes');

-- Validaciones (usuario C sin tienda; cada fallo no deja filas).
select pg_temp.reset_role();
select pg_temp.act_as('cccccccc-0000-0000-0000-00000000000c');
select is(pg_temp.err($$ select public.create_store('   ') $$), 'invalid_input', 'nombre vacío');
select is(pg_temp.err($$ select public.create_store('X', 'nio') $$), 'invalid_input', 'moneda en minúsculas');
select is(pg_temp.err($$ select public.create_store('X', 'NIO', 'es-NI', 'Marte/Olimpo') $$), 'invalid_input', 'zona horaria inexistente');

-- Sin sesión.
select pg_temp.reset_role();
set local role anon;
select is(pg_temp.err($$ select public.create_store('X') $$) like '%permission denied%', true, 'anon no puede ejecutar create_store');

select * from finish();
rollback;
