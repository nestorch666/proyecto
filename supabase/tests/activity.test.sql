-- Pruebas (pgTAP) · 11.2: historial de actividad. Qué se anota, quién lo lee y que el cliente
-- no lo pueda escribir ni borrar. Ejecutadas COMO cada usuario (rol `authenticated` + claims).
begin;
create extension if not exists pgtap with schema extensions;
select plan(58);

-- ------------------------------------------------------------------ Fixtures
-- S1: dueña A, administradora de catálogo M, vendedora C. S2: dueña B. N: sin tienda (invitable).
insert into auth.users (id, aud, role, email, email_confirmed_at) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'A@test.dev', now()),
  ('ffffffff-0000-0000-0000-00000000000f', 'authenticated', 'authenticated', 'm@test.dev', now()),
  ('cccccccc-0000-0000-0000-00000000000c', 'authenticated', 'authenticated', 'c@test.dev', now()),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'b@test.dev', now()),
  ('22222222-0000-0000-0000-000000000022', 'authenticated', 'authenticated', 'n@test.dev', now());

insert into public.stores (id) values
  ('51000000-0000-0000-0000-000000000001'),
  ('52000000-0000-0000-0000-000000000002');
insert into public.settings (store_id, store_name) values
  ('51000000-0000-0000-0000-000000000001', 'Tienda 1'),
  ('52000000-0000-0000-0000-000000000002', 'Tienda 2');
insert into public.store_members (store_id, user_id, role) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'owner'),
  ('51000000-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-00000000000f', 'catalog_manager'),
  ('51000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-00000000000c', 'seller'),
  ('52000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'owner');

-- Las altas de los fixtures (hechas como superusuario) quedan sin actor. Se parte de cero.
select is((select count(*)::int from public.activity_log where actor_id is not null), 0,
  'cambios hechos desde el SQL Editor quedan sin actor ("sistema")');
select is((select count(*)::int from public.activity_log where action = 'member.joined'), 4,
  'las altas de personal se anotan (member.joined)');
delete from public.activity_log;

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
-- Lectura como superusuario (sin RLS): cuántas entradas de una acción hay en S1.
create function pg_temp.n(p_action text) returns int language sql security definer as $$
  select count(*)::int from public.activity_log
  where store_id = '51000000-0000-0000-0000-000000000001' and action = p_action
$$;
create function pg_temp.last(p_action text) returns public.activity_log language sql security definer as $$
  select * from public.activity_log
  where store_id = '51000000-0000-0000-0000-000000000001' and action = p_action
  order by id desc limit 1
$$;
grant execute on all functions in schema pg_temp to public;

-- =================================================== 1. Estructura y privilegios
select ok((select relrowsecurity from pg_class where oid = 'public.activity_log'::regclass),
  'activity_log tiene RLS');
select is(has_table_privilege('authenticated', 'public.activity_log', 'INSERT, UPDATE, DELETE, TRUNCATE'),
  false, 'el cliente no escribe, cambia ni borra el historial');
select is(has_table_privilege('anon', 'public.activity_log', 'SELECT'), false, 'anon no lee el historial');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private' and p.proname like 'log\_%'
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  0, 'las funciones que anotan no son ejecutables por el cliente');

-- =================================================== 2. Prendas (dueña A)
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.products (id, store_id, name, category, price)
  values ('a1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Blusa', 'Tops', 10000);
reset role;
select is(pg_temp.n('product.created'), 1, 'crear prenda → product.created');
select is((pg_temp.last('product.created')).actor_email, 'a@test.dev', 'con el correo (en minúsculas) de quien lo hizo');
select is((pg_temp.last('product.created')).actor_id, 'aaaaaaaa-0000-0000-0000-00000000000a'::uuid, 'y su id');
select is((pg_temp.last('product.created')).summary, 'Blusa', 'resumen: nombre de la prenda');

select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
update public.products set price = 12000 where id = 'a1000000-0000-0000-0000-000000000001';
update public.products set active = false where id = 'a1000000-0000-0000-0000-000000000001';
update public.products set active = true where id = 'a1000000-0000-0000-0000-000000000001';
update public.products set name = 'Blusa lino', category = 'Blusas' where id = 'a1000000-0000-0000-0000-000000000001';
update public.products set photo_url = '51000000-0000-0000-0000-000000000001/a.jpg' where id = 'a1000000-0000-0000-0000-000000000001';
update public.products set photo_url = '51000000-0000-0000-0000-000000000001/b.jpg' where id = 'a1000000-0000-0000-0000-000000000001';
update public.products set photo_url = null where id = 'a1000000-0000-0000-0000-000000000001';
reset role;
select is((pg_temp.last('product.price_changed')).details ->> 'from', '10000', 'precio: guarda el anterior');
select is((pg_temp.last('product.price_changed')).details ->> 'to', '12000', 'precio: y el nuevo');
select is(pg_temp.n('product.hidden'), 1, 'ocultar del catálogo → product.hidden');
select is(pg_temp.n('product.published'), 1, 'publicar → product.published');
select is((pg_temp.last('product.updated')).details ->> 'categoryTo', 'Blusas', 'nombre/categoría → product.updated');
select is((pg_temp.last('product.updated')).details ->> 'nameFrom', 'Blusa', 'con el nombre anterior');
select is((pg_temp.last('product.photo_added')).details ->> 'to', '51000000-0000-0000-0000-000000000001/a.jpg',
  'foto nueva → product.photo_added con la ruta');
select is((pg_temp.last('product.photo_replaced')).details ->> 'from', '51000000-0000-0000-0000-000000000001/a.jpg',
  'foto cambiada → product.photo_replaced con la ruta anterior');
select is((pg_temp.last('product.photo_removed')).details ->> 'from', '51000000-0000-0000-0000-000000000001/b.jpg',
  'foto quitada → product.photo_removed');

-- Guardar sin cambios no anota nada.
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select throws_ok($$update public.activity_log set summary = 'x'$$, '42501', null,
  'la dueña no puede modificar entradas');
reset role;
select is((select count(*)::int from public.activity_log), 8, '8 entradas hasta aquí (una por cambio)');
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
update public.products set name = name where id = 'a1000000-0000-0000-0000-000000000001';
reset role;
select is((select count(*)::int from public.activity_log), 8, 'guardar sin cambios no anota nada');

-- =================================================== 3. Variantes y stock
select pg_temp.act_as('ffffffff-0000-0000-0000-00000000000f');
insert into public.variants (id, store_id, product_id, size, color, stock) values
  ('b1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
   'a1000000-0000-0000-0000-000000000001', 'M', 'Azul', 5);
update public.variants set stock = 8 where id = 'b1000000-0000-0000-0000-000000000001';
update public.variants set price_override = 15000 where id = 'b1000000-0000-0000-0000-000000000001';
reset role;
select is((pg_temp.last('variant.created')).summary, 'Blusa lino · M Azul', 'crear variante → variant.created');
select is((pg_temp.last('variant.created')).actor_email, 'm@test.dev', 'la administradora de catálogo queda como actora');
select is((pg_temp.last('variant.stock_changed')).details ->> 'from', '5', 'ajuste manual de stock: de');
select is((pg_temp.last('variant.stock_changed')).details ->> 'to', '8', 'ajuste manual de stock: a');
select is(pg_temp.n('variant.price_changed'), 1, 'precio especial → variant.price_changed');

-- Lo que mueven los pedidos NO es un ajuste manual.
select pg_temp.act_as('cccccccc-0000-0000-0000-00000000000c');
select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"tienda","status":"reserved","items":[{"variantId":"b1000000-0000-0000-0000-000000000001","qty":2}]}');
select public.transition_order((select id from public.orders where number = 1), 'cancelled');
select public.create_order('51000000-0000-0000-0000-000000000001',
  '{"channel":"tienda","items":[{"variantId":"b1000000-0000-0000-0000-000000000001","qty":1}]}');
select public.transition_order((select id from public.orders where number = 2), 'delivered');
-- Y la marca "por pedido" no se queda pegada: un ajuste manual en la misma transacción sí se anota.
reset role;
select is((select stock from public.variants where id = 'b1000000-0000-0000-0000-000000000001'), 7,
  'los pedidos movieron el stock (8 − 2 + 2 − 1)');
select is(pg_temp.n('variant.stock_changed'), 1, 'apartar, cancelar y entregar no se anotan como ajuste');
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
update public.variants set stock = 10 where id = 'b1000000-0000-0000-0000-000000000001';
reset role;
select is(pg_temp.n('variant.stock_changed'), 2, 'un ajuste manual después de un pedido sí se anota');

-- La vendedora no ve el historial (y no puede cambiar stock: lo prueba rls.test).
select pg_temp.act_as('cccccccc-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.activity_log), 0, 'la vendedora no ve el historial');
select pg_temp.act_as('ffffffff-0000-0000-0000-00000000000f');
select is((select count(*)::int from public.activity_log), 0, 'la administradora de catálogo no ve el historial');
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.activity_log), 0, 'la dueña de otra tienda no ve este historial');
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select ok((select count(*)::int from public.activity_log) > 0, 'la dueña ve el historial de su tienda');
select throws_ok($$insert into public.activity_log (store_id, action, entity_type)
  values ('51000000-0000-0000-0000-000000000001', 'product.created', 'product')$$,
  '42501', null, 'ni la dueña puede inventar entradas');
select throws_ok($$delete from public.activity_log$$, '42501', null, 'ni borrarlas');
select throws_ok($$select app_private.log_activity('51000000-0000-0000-0000-000000000001',
  'product.created', 'product', null, 'x')$$, '42501', null, 'ni llamar a la función interna');
select pg_temp.act_anon();
select throws_ok($$select count(*) from public.activity_log$$, '42501', null, 'anon: sin acceso');
reset role;

-- =================================================== 4. Importación: una sola entrada
select pg_temp.act_as('ffffffff-0000-0000-0000-00000000000f');
select public.import_catalog('51000000-0000-0000-0000-000000000001',
  $j$[{"id":"a1000000-0000-0000-0000-0000000000a1","name":"Jean","category":"Jeans","price":85000,"wholesalePrice":null,"active":true}]$j$::jsonb,
  $j$[{"id":"b1000000-0000-0000-0000-0000000000a1","productId":"a1000000-0000-0000-0000-0000000000a1","size":"M","color":"Azul","stock":5,"priceOverride":null},
      {"id":"b1000000-0000-0000-0000-0000000000a2","productId":"a1000000-0000-0000-0000-0000000000a1","size":"L","color":"Azul","stock":3,"priceOverride":null}]$j$::jsonb);
reset role;
select is(pg_temp.n('catalog.imported'), 1, 'importar CSV → una entrada catalog.imported');
select is((pg_temp.last('catalog.imported')).details, '{"products": 1, "variants": 2}'::jsonb, 'con cuántas filas creó');
select is((select count(*)::int from public.activity_log where summary like 'Jean%'), 0,
  'sin una entrada por fila importada');
select is(current_setting('app.activity_bulk', true), '', 'la marca de importación no queda activa');
select pg_temp.act_as('cccccccc-0000-0000-0000-00000000000c');
select throws_ok($$select public.import_catalog('51000000-0000-0000-0000-000000000001', '[]'::jsonb,
  '[{"id":"b1000000-0000-0000-0000-0000000000b1","productId":"a1000000-0000-0000-0000-000000000001","size":"S","color":"Azul","stock":1}]'::jsonb)$$,
  '42501', null, 'import_catalog (ahora definer) sigue negando a la vendedora');
reset role;

-- =================================================== 5. Ajustes y catálogo público
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
update public.settings set slug = 'tienda-uno', catalog_enabled = true
  where store_id = '51000000-0000-0000-0000-000000000001';
update public.settings set catalog_enabled = false, store_name = 'Tienda Uno', reservation_days = 5
  where store_id = '51000000-0000-0000-0000-000000000001';
reset role;
select is(pg_temp.n('catalog.enabled'), 1, 'activar el catálogo → catalog.enabled');
select is(pg_temp.n('catalog.disabled'), 1, 'desactivarlo → catalog.disabled');
select is((pg_temp.last('catalog.link_changed')).details ->> 'to', 'tienda-uno', 'cambiar el link → catalog.link_changed');
select is((pg_temp.last('settings.updated')).details -> 'fields', '["reservationDays", "storeName"]'::jsonb,
  'otros ajustes → settings.updated con los campos cambiados');

-- =================================================== 6. Personal
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select public.invite_member('51000000-0000-0000-0000-000000000001', 'N@test.dev', 'seller');
select public.invite_member('51000000-0000-0000-0000-000000000001', 'n@test.dev', 'catalog_manager');
reset role;
select is((pg_temp.last('member.invited')).summary, 'n@test.dev', 'invitar → member.invited');
select is((pg_temp.last('invitation.updated')).details ->> 'to', 'catalog_manager', 're-invitar con otro rol → invitation.updated');
select pg_temp.act_as('22222222-0000-0000-0000-000000000022');
select public.accept_invitation();
reset role;
select is((pg_temp.last('member.joined')).actor_email, 'n@test.dev', 'aceptar → member.joined (actora: la invitada)');
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select public.set_member_role('51000000-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000022', 'seller');
select public.suspend_member('51000000-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000022');
select public.reactivate_member('51000000-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000022');
select public.remove_member('51000000-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000022');
select public.invite_member('51000000-0000-0000-0000-000000000001', 'otra@test.dev', 'seller');
select public.revoke_invitation((select id from public.store_invitations where email = 'otra@test.dev'));
reset role;
select is((pg_temp.last('member.role_changed')).details, '{"from": "catalog_manager", "to": "seller"}'::jsonb,
  'cambiar rol → member.role_changed');
select is(pg_temp.n('member.suspended') + pg_temp.n('member.reactivated'), 2, 'suspender y reactivar se anotan');
select is((pg_temp.last('member.removed')).summary, 'n@test.dev', 'quitar → member.removed');
select is((pg_temp.last('invitation.revoked')).actor_email, 'a@test.dev', 'revocar invitación → invitation.revoked');

-- =================================================== 7. Aislamiento y borrado
select is((select count(*)::int from public.activity_log where store_id = '52000000-0000-0000-0000-000000000002'), 0,
  'nada de S1 se anotó en S2');
-- Borrar la persona no borra su historial: queda el correo.
delete from auth.users where id = 'ffffffff-0000-0000-0000-00000000000f';
select is((select count(*)::int from public.activity_log where actor_email = 'm@test.dev' and actor_id is null) > 0, true,
  'si se borra la cuenta, la entrada queda con el correo');
-- Borrar la tienda completa sigue funcionando (y se lleva su historial).
select lives_ok($$delete from public.stores where id = '51000000-0000-0000-0000-000000000001'$$,
  'borrar una tienda completa sigue funcionando');
select is((select count(*)::int from public.activity_log where store_id = '51000000-0000-0000-0000-000000000001'), 0,
  'y su historial se va con ella');

select * from finish();
rollback;
