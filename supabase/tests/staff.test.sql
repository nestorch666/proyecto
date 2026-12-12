-- Pruebas (pgTAP) · 11.1: personal autorizado. Roles, invitaciones, suspensión, última dueña
-- y aislamiento entre tiendas, ejecutadas COMO cada usuario (rol `authenticated` + claims).
begin;
create extension if not exists pgtap with schema extensions;
select plan(91);

-- ------------------------------------------------------------------ Fixtures
-- S1: dueñas A y O, administradora de catálogo M, vendedora C. S2: dueña B, vendedora X.
-- S3: dueña Z (para borrar una tienda completa). Sin tienda: N, Q, E (correo confirmado)
-- y U (correo SIN confirmar).
insert into auth.users (id, aud, role, email, email_confirmed_at) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'a@test.dev', now()),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'authenticated', 'authenticated', 'o@test.dev', now()),
  ('ffffffff-0000-0000-0000-00000000000f', 'authenticated', 'authenticated', 'm@test.dev', now()),
  ('cccccccc-0000-0000-0000-00000000000c', 'authenticated', 'authenticated', 'C@Test.dev', now()),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'b@test.dev', now()),
  ('11111111-0000-0000-0000-000000000011', 'authenticated', 'authenticated', 'x@test.dev', now()),
  ('22222222-0000-0000-0000-000000000022', 'authenticated', 'authenticated', 'n@test.dev', now()),
  ('33333333-0000-0000-0000-000000000033', 'authenticated', 'authenticated', 'u@test.dev', null),
  ('44444444-0000-0000-0000-000000000044', 'authenticated', 'authenticated', 'e@test.dev', now()),
  ('55555555-0000-0000-0000-000000000055', 'authenticated', 'authenticated', 'q@test.dev', now()),
  ('66666666-0000-0000-0000-000000000066', 'authenticated', 'authenticated', 'z@test.dev', now());

insert into public.stores (id) values
  ('51000000-0000-0000-0000-000000000001'),
  ('52000000-0000-0000-0000-000000000002'),
  ('53000000-0000-0000-0000-000000000003');
insert into public.settings (store_id, store_name) values
  ('51000000-0000-0000-0000-000000000001', 'Tienda 1'),
  ('52000000-0000-0000-0000-000000000002', 'Tienda 2'),
  ('53000000-0000-0000-0000-000000000003', 'Tienda 3');
insert into public.store_members (store_id, user_id, role) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'owner'),
  ('51000000-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-00000000000e', 'owner'),
  ('51000000-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-00000000000f', 'catalog_manager'),
  ('51000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000c', 'seller'),
  ('52000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'owner'),
  ('52000000-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000011', 'seller'),
  ('53000000-0000-0000-0000-000000000003', '66666666-0000-0000-0000-000000000066', 'owner');
insert into public.products (id, store_id, name, category, price) values
  ('a1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'P1', 'Cat', 1000),
  ('a2000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000002', 'P2', 'Cat', 2000);
insert into public.variants (id, store_id, product_id, size, color, stock) values
  ('b1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'M', 'Azul', 5),
  ('b2000000-0000-0000-0000-000000000002', '52000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000002', 'M', 'Azul', 5);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.act_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
end $$;
create function pg_temp.affected(p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute 'with r as (' || p_sql || ' returning 1) select count(*) from r' into n;
  return n;
end $$;
grant execute on all functions in schema pg_temp to public;

-- =================================================== 1. Estructura y privilegios
select ok((select relrowsecurity from pg_class where oid = 'public.store_invitations'::regclass),
  'store_invitations tiene RLS');
select is(has_table_privilege('authenticated', 'public.store_members', 'INSERT, UPDATE, DELETE'),
  false, 'el cliente no escribe store_members directamente');
select is(has_table_privilege('authenticated', 'public.store_invitations', 'INSERT, UPDATE, DELETE'),
  false, 'el cliente no escribe store_invitations directamente');
select is(has_table_privilege('anon', 'public.store_invitations', 'SELECT'),
  false, 'anon no lee invitaciones');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('invite_member', 'revoke_invitation',
      'set_member_role', 'suspend_member', 'reactivate_member', 'remove_member',
      'accept_invitation', 'my_access', 'can_manage_catalog')
      and p.prosecdef and p.proconfig @> array['search_path=""']),
  9, 'las 9 funciones nuevas son security definer con search_path vacío');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('invite_member', 'revoke_invitation',
      'set_member_role', 'suspend_member', 'reactivate_member', 'remove_member',
      'accept_invitation', 'my_access', 'can_manage_catalog')
      and has_function_privilege('anon', p.oid, 'EXECUTE')),
  0, 'anon no ejecuta ninguna función de personal');
select is((select email from public.store_members where user_id = 'cccccccc-0000-0000-0000-00000000000c'),
  'c@test.dev', 'el correo del miembro se completa solo y en minúsculas');
select is((select column_default from information_schema.columns
    where table_schema = 'public' and table_name = 'store_members' and column_name = 'role'),
  '''seller''::member_role', 'el rol por defecto ya no es owner');

-- anon
select pg_temp.act_anon();
select throws_ok('select count(*) from public.store_invitations', '42501', null, 'anon no lee invitaciones');
select throws_ok('select public.my_access()', '42501', null, 'anon no ejecuta my_access');
reset role;

-- =================================================== 2. Dueña A: invita
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select lives_ok($$select public.invite_member('51000000-0000-0000-0000-000000000001', '  N@Test.DEV ', 'seller')$$,
  'A invita a N como vendedora');
select is((select count(*)::int from public.store_invitations
    where email = 'n@test.dev' and role = 'seller' and status = 'pending'),
  1, 'la invitación queda pendiente con el correo normalizado');
select lives_ok($$select public.invite_member('51000000-0000-0000-0000-000000000001', 'n@test.dev', 'catalog_manager')$$,
  'invitar de nuevo el mismo correo no falla');
select is((select count(*)::int || ':' || min(role::text) from public.store_invitations
    where email = 'n@test.dev' and status = 'pending'),
  '1:catalog_manager', 'no duplica: actualiza el rol de la pendiente');
select throws_ok($$select public.invite_member('51000000-0000-0000-0000-000000000001', 'no-es-correo', 'seller')$$,
  'invalid_input', 'correo inválido');
select throws_ok($$select public.invite_member('51000000-0000-0000-0000-000000000001', 'k@test.dev', 'owner')$$,
  'invalid_input', 'no se puede invitar como dueña');
select throws_ok($$select public.invite_member('51000000-0000-0000-0000-000000000001', 'c@test.dev', 'seller')$$,
  'already_member', 'no se invita a quien ya es miembro');
select throws_ok($$select public.invite_member('52000000-0000-0000-0000-000000000002', 'k@test.dev', 'seller')$$,
  '42501', null, 'A no invita a la tienda de otra dueña');
select throws_ok($$insert into public.store_invitations (store_id, email, role) values ('51000000-0000-0000-0000-000000000001', 'k@test.dev', 'seller')$$,
  '42501', null, 'A no inserta invitaciones directamente');
select lives_ok($$select public.invite_member('51000000-0000-0000-0000-000000000001', 'x@test.dev', 'seller')$$,
  'A invita a X (que ya es de otra tienda)');
select lives_ok($$select public.invite_member('51000000-0000-0000-0000-000000000001', 'q@test.dev', 'seller')$$,
  'A invita a Q');
select lives_ok($$select public.invite_member('51000000-0000-0000-0000-000000000001', 'u@test.dev', 'seller')$$,
  'A invita a U (correo sin confirmar)');
select is((select count(*)::int from public.store_members), 4, 'A (dueña) ve a todo su personal');
reset role;

-- =================================================== 3. Administradora de catálogo M
select pg_temp.act_as('ffffffff-0000-0000-0000-00000000000f');
select lives_ok($$insert into public.products (store_id, name, category, price) values ('51000000-0000-0000-0000-000000000001', 'Nueva', 'Cat', 500)$$,
  'M crea productos');
select is(pg_temp.affected($$update public.products set price = 1500 where id = 'a1000000-0000-0000-0000-000000000001'$$),
  1::bigint, 'M cambia precios');
select is(pg_temp.affected($$update public.products set active = false where id = 'a1000000-0000-0000-0000-000000000001'$$),
  1::bigint, 'M oculta prendas');
select is(pg_temp.affected($$update public.variants set stock = 8 where id = 'b1000000-0000-0000-0000-000000000001'$$),
  1::bigint, 'M ajusta el stock');
select lives_ok($$insert into public.variants (store_id, product_id, size, color) values ('51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'L', 'Rojo')$$,
  'M agrega tallas y colores');
select lives_ok($$insert into storage.objects (bucket_id, name) values ('product-photos', '51000000-0000-0000-0000-000000000001/m.webp')$$,
  'M sube fotos a su tienda');
select lives_ok($$select public.import_catalog('51000000-0000-0000-0000-000000000001',
    '[{"id":"a9000000-0000-0000-0000-000000000009","name":"Imp","category":"Cat","price":100}]',
    '[{"id":"b9000000-0000-0000-0000-000000000009","productId":"a9000000-0000-0000-0000-000000000009","size":"S","color":"Negro","stock":1}]')$$,
  'M importa catálogo');
select is(pg_temp.affected($$update public.settings set store_name = 'hack' where store_id = '51000000-0000-0000-0000-000000000001'$$),
  0::bigint, 'M no edita los ajustes');
select is(pg_temp.affected($$update public.settings set catalog_enabled = true where store_id = '51000000-0000-0000-0000-000000000001'$$),
  0::bigint, 'M no activa el catálogo público');
select throws_ok($$select public.invite_member('51000000-0000-0000-0000-000000000001', 'k@test.dev', 'seller')$$,
  '42501', null, 'M no invita personal');
select throws_ok($$select public.suspend_member('51000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000c')$$,
  '42501', null, 'M no suspende personal');
select is((select count(*)::int from public.store_invitations), 0, 'M no ve las invitaciones');
select is((select count(*)::int from public.store_members), 1, 'M solo ve su propia membresía');
select is(pg_temp.affected($$update public.products set price = 1 where store_id = '52000000-0000-0000-0000-000000000002'$$),
  0::bigint, 'M no toca el catálogo de otra tienda');
reset role;

-- =================================================== 4. Vendedora C
select pg_temp.act_as('cccccccc-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.products), 3, 'C consulta el catálogo');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('product-photos', '51000000-0000-0000-0000-000000000001/c.webp')$$,
  '42501', null, 'C no sube fotos');
select throws_ok($$select public.import_catalog('51000000-0000-0000-0000-000000000001', '[]',
    '[{"id":"b8000000-0000-0000-0000-000000000008","productId":"a1000000-0000-0000-0000-000000000001","size":"XS","color":"Negro","stock":1}]')$$,
  '42501', null, 'C no importa catálogo');
select lives_ok($$insert into public.customers (store_id, name, phone) values ('51000000-0000-0000-0000-000000000001', 'Ana', '+50588111111')$$,
  'C registra clientes');
select throws_ok($$select public.invite_member('51000000-0000-0000-0000-000000000001', 'k@test.dev', 'seller')$$,
  '42501', null, 'C no invita personal');
select throws_ok($$select public.set_member_role('51000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000c', 'catalog_manager')$$,
  '42501', null, 'C no cambia su propio rol');
select is((public.my_access() ->> 'role'), 'seller', 'my_access informa el rol de C');
reset role;

-- =================================================== 5. Aceptar invitaciones
select pg_temp.act_as('22222222-0000-0000-0000-000000000022');
select is((public.my_access() ->> 'status'), 'invited', 'N ve que tiene una invitación');
select is(public.accept_invitation(), '51000000-0000-0000-0000-000000000001'::uuid, 'N acepta y entra a S1');
select is(public.my_access() - 'storeId',
  '{"status":"active","storeName":"Tienda 1","role":"catalog_manager"}'::jsonb,
  'N queda activa con el rol de la invitación');
select is(public.accept_invitation(), null::uuid, 'aceptar dos veces no hace nada');
select is((select count(*)::int from public.products), 3, 'N ya ve el catálogo de S1');
reset role;
select is((select status::text || ':' || coalesce(accepted_by::text, '') from public.store_invitations where email = 'n@test.dev'),
  'accepted:22222222-0000-0000-0000-000000000022', 'la invitación queda aceptada por N');
select is((select invited_by from public.store_members where user_id = '22222222-0000-0000-0000-000000000022'),
  'aaaaaaaa-0000-0000-0000-00000000000a'::uuid, 'se guarda quién invitó');

-- Sin invitación, con correo sin confirmar, o con el correo "falsificado" en el token.
select pg_temp.act_as('44444444-0000-0000-0000-000000000044');
select is(public.accept_invitation(), null::uuid, 'E (sin invitación) no entra a ninguna tienda');
select is(public.my_access(), '{"status":"none"}'::jsonb, 'E queda sin tienda (puede crear la suya)');
select is((select count(*)::int from public.products), 0, 'E no ve nada de S1');
select set_config('request.jwt.claims',
  '{"sub":"44444444-0000-0000-0000-000000000044","role":"authenticated","email":"q@test.dev"}', true);
select is(public.accept_invitation(), null::uuid, 'E no usa la invitación de Q poniendo su correo en el token');
reset role;
select pg_temp.act_as('33333333-0000-0000-0000-000000000033');
select is(public.accept_invitation(), null::uuid, 'U (correo sin confirmar) no acepta su invitación');
reset role;

-- X ya pertenece a S2: una persona = una tienda.
select pg_temp.act_as('11111111-0000-0000-0000-000000000011');
select throws_ok('select public.accept_invitation()', 'already_has_store', 'X (de otra tienda) no acepta');
select is((public.my_access() ->> 'storeName'), 'Tienda 2', 'X sigue en su tienda');
reset role;

-- Revocar: B (otra tienda) no puede; A sí; Q ya no entra.
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-00000000000b');
select throws_ok($$select public.revoke_invitation((select id from public.store_invitations where email = 'q@test.dev'))$$,
  '42501', null, 'B no revoca invitaciones de S1 (ni las ve)');
select is((select count(*)::int from public.store_members where store_id = '51000000-0000-0000-0000-000000000001'),
  0, 'B no ve el personal de S1');
reset role;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select lives_ok($$select public.revoke_invitation((select id from public.store_invitations where email = 'q@test.dev'))$$,
  'A revoca la invitación de Q');
select throws_ok($$select public.revoke_invitation((select id from public.store_invitations where email = 'n@test.dev'))$$,
  'invalid_input', 'no se revoca una invitación ya aceptada');
reset role;
select pg_temp.act_as('55555555-0000-0000-0000-000000000055');
select is(public.accept_invitation(), null::uuid, 'Q no entra con una invitación revocada');
reset role;

-- =================================================== 6. Dueña A administra al personal
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select lives_ok($$select public.set_member_role('51000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000c', 'catalog_manager')$$,
  'A cambia el rol de C');
select is((select role::text from public.store_members where user_id = 'cccccccc-0000-0000-0000-00000000000c'),
  'catalog_manager', 'C ahora administra el catálogo');
select throws_ok($$select public.set_member_role('51000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000c', 'owner')$$,
  'invalid_input', 'nadie se vuelve dueña con set_member_role');
select throws_ok($$select public.set_member_role('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'seller')$$,
  'cannot_change_self', 'A no cambia su propio rol');
select throws_ok($$select public.suspend_member('51000000-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-00000000000e')$$,
  'cannot_change_owner', 'A no suspende a otra dueña');
select throws_ok($$select public.remove_member('51000000-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-00000000000e')$$,
  'cannot_change_owner', 'A no quita a otra dueña');
select throws_ok($$select public.suspend_member('51000000-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000011')$$,
  'not_found', 'A no actúa sobre personal de otra tienda (S1)');
select throws_ok($$select public.suspend_member('52000000-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000011')$$,
  '42501', null, 'A no actúa sobre personal de otra tienda (S2)');
select lives_ok($$select public.suspend_member('51000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000c')$$,
  'A suspende a C');
reset role;

-- C suspendida: pierde el acceso a todo en su siguiente petición.
select pg_temp.act_as('cccccccc-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.products), 0, 'C suspendida no ve el catálogo');
select is((select count(*)::int from public.customers), 0, 'C suspendida no ve clientes');
select throws_ok($$select public.import_customers('51000000-0000-0000-0000-000000000001', '[{"name":"Zoe","phone":"+50588222222"}]')$$,
  '42501', null, 'C suspendida no ejecuta funciones de la tienda');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('product-photos', '51000000-0000-0000-0000-000000000001/c2.webp')$$,
  '42501', null, 'C suspendida no sube fotos');
select is((public.my_access() ->> 'status'), 'suspended', 'my_access informa la suspensión');
select throws_ok($$select public.create_store('Mi escape')$$, 'already_has_store',
  'C suspendida no esquiva la suspensión creando otra tienda');
reset role;

select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select lives_ok($$select public.reactivate_member('51000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000c')$$,
  'A reactiva a C');
reset role;
select pg_temp.act_as('cccccccc-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.products), 3, 'C reactivada vuelve a ver el catálogo');
reset role;

select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select lives_ok($$select public.remove_member('51000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000c')$$,
  'A quita a C');
reset role;
select pg_temp.act_as('cccccccc-0000-0000-0000-00000000000c');
select is(public.my_access(), '{"status":"none"}'::jsonb, 'C quitada queda sin tienda');
select is((select count(*)::int from public.products), 0, 'C quitada no ve nada de S1');
reset role;

-- =================================================== 7. Siempre una dueña activa
-- Incluso como superusuario (SQL Editor): la base lo impide.
select lives_ok($$delete from public.store_members where user_id = 'eeeeeeee-0000-0000-0000-00000000000e'$$,
  'quitar a una dueña cuando queda otra sí se puede');
select throws_ok($$delete from public.store_members where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$,
  'last_owner', 'no se borra a la última dueña');
select throws_ok($$update public.store_members set role = 'seller' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$,
  'last_owner', 'no se cambia el rol de la última dueña');
select throws_ok($$update public.store_members set status = 'suspended' where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$,
  'last_owner', 'no se suspende a la última dueña');
select throws_ok($$delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-00000000000a'$$,
  'last_owner', 'no se borra en Auth la cuenta de la última dueña');
select lives_ok($$delete from public.stores where id = '53000000-0000-0000-0000-000000000003'$$,
  'borrar una tienda completa (con su dueña) sí se puede');

-- Nada de lo intentado tocó S2.
select is((select count(*)::int from public.store_members where store_id = '52000000-0000-0000-0000-000000000002'),
  2, 'el personal de S2 sigue igual');
select is((select price from public.products where id = 'a2000000-0000-0000-0000-000000000002'),
  2000::bigint, 'el catálogo de S2 sigue igual');

select * from finish();
rollback;
