-- Pruebas (pgTAP) · 8.8: import_customers / import_catalog, ejecutadas COMO usuarios.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'a@test.dev'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'b@test.dev');
insert into public.stores (id) values
  ('51000000-0000-0000-0000-000000000001'),
  ('52000000-0000-0000-0000-000000000002');
insert into public.store_members (store_id, user_id, role) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'owner'),
  ('52000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'owner');
insert into public.products (id, store_id, name, category, price) values
  ('a1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Existente', 'Cat', 1000),
  ('a2000000-0000-0000-0000-000000000009', '52000000-0000-0000-0000-000000000002', 'Ajeno', 'Cat', 1000);
insert into public.variants (id, store_id, product_id, size, color, stock) values
  ('b1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', 'M', 'Azul', 5);
insert into public.customers (id, store_id, name, phone) values
  ('c1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'Ya estaba', '+50588000001');

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.reset_role() returns void language plpgsql as $$
begin execute 'reset role'; end $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
declare v_msg text; v_detail text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
  return v_msg || coalesce(' ' || nullif(v_detail, ''), '');
end $$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');

-- ------------------------------------------------------------------ Clientes
select is(
  public.import_customers('51000000-0000-0000-0000-000000000001', $j$[
    {"id":"c1000000-0000-0000-0000-0000000000a1","name":"Ana","phone":"+50588000010","usualSize":"M","tags":["vip","Zona Norte"],"notes":"hola"},
    {"id":"c1000000-0000-0000-0000-0000000000a2","name":"Luis","phone":"+50588000011","usualSize":null,"tags":[],"notes":null},
    {"id":"c1000000-0000-0000-0000-0000000000a3","name":"Repetido en archivo","phone":"+50588000010","tags":[]},
    {"id":"c1000000-0000-0000-0000-0000000000a4","name":"Ya registrado","phone":"+50588000001","tags":[]}
  ]$j$::jsonb),
  '{"created": 2}'::jsonb,
  'clientes: crea los nuevos y omite teléfono repetido (en el archivo y ya registrado)');
select is(
  (select tags::text || usual_size || notes from public.customers where phone = '+50588000010'),
  '{vip,"Zona Norte"}Mhola', 'clientes: guarda etiquetas, talla y notas');
select is(
  public.import_customers('51000000-0000-0000-0000-000000000001',
    '[{"id":"c1000000-0000-0000-0000-0000000000a1","name":"Ana","phone":"+50588000010","tags":[]}]'::jsonb),
  '{"created": 0}'::jsonb, 'clientes: reintentar el mismo archivo no duplica');
select is((select count(*)::int from public.customers where store_id = '51000000-0000-0000-0000-000000000001'),
  3, 'clientes: 1 previo + 2 nuevos');
select is(
  pg_temp.err($q$select public.import_customers('51000000-0000-0000-0000-000000000001', $j$[
    {"id":"c1000000-0000-0000-0000-0000000000b1","name":"Válido","phone":"+50588000020","tags":[]},
    {"id":"c1000000-0000-0000-0000-0000000000b2","name":"Roto","phone":"123","tags":[]}
  ]$j$::jsonb)$q$),
  'new row for relation "customers" violates check constraint "customers_phone_check"',
  'clientes: una fila inválida cancela el archivo');
select is((select count(*)::int from public.customers where phone = '+50588000020'), 0,
  'clientes: todo o nada, la fila válida tampoco entró');
select is(pg_temp.err($q$select public.import_customers('51000000-0000-0000-0000-000000000001', '[]'::jsonb)$q$),
  'invalid_input Entre 1 y 2000 clientes por archivo', 'clientes: lote vacío es inválido');
select is(pg_temp.err($q$select public.import_customers('51000000-0000-0000-0000-000000000001',
  (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', 'x', 'phone', '+5058800' || lpad(g::text, 4, '0'), 'tags', '[]'::jsonb))
   from generate_series(1, 2001) g))$q$),
  'invalid_input Entre 1 y 2000 clientes por archivo', 'clientes: más de 2000 filas es inválido');
select is(pg_temp.err($q$select public.import_customers('52000000-0000-0000-0000-000000000002',
  '[{"id":"c1000000-0000-0000-0000-0000000000c1","name":"X","phone":"+50588000030","tags":[]}]'::jsonb)$q$),
  'forbidden', 'clientes: no se puede importar a una tienda ajena');

-- ------------------------------------------------------------------ Catálogo
select is(
  public.import_catalog('51000000-0000-0000-0000-000000000001',
    $j$[{"id":"a1000000-0000-0000-0000-0000000000a1","name":"Nuevo","category":"Jeans","price":85000,"wholesalePrice":70000,"active":true},
        {"id":"a1000000-0000-0000-0000-0000000000a2","name":"Sin mayorista","category":"Tops","price":35050,"wholesalePrice":null,"active":true}]$j$::jsonb,
    $j$[{"id":"b1000000-0000-0000-0000-0000000000a1","productId":"a1000000-0000-0000-0000-0000000000a1","size":"M","color":"Azul","stock":5,"priceOverride":null},
        {"id":"b1000000-0000-0000-0000-0000000000a2","productId":"a1000000-0000-0000-0000-0000000000a1","size":"L","color":"Azul","stock":3,"priceOverride":90000},
        {"id":"b1000000-0000-0000-0000-0000000000a3","productId":"a1000000-0000-0000-0000-0000000000a2","size":"M","color":"Negro","stock":0,"priceOverride":null},
        {"id":"b1000000-0000-0000-0000-0000000000a4","productId":"a1000000-0000-0000-0000-000000000001","size":"L","color":"Azul","stock":2,"priceOverride":null},
        {"id":"b1000000-0000-0000-0000-0000000000a5","productId":"a1000000-0000-0000-0000-000000000001","size":"M","color":"Azul","stock":9,"priceOverride":null}]$j$::jsonb),
  '{"products": 2, "variants": 4}'::jsonb,
  'catálogo: crea productos y variantes (también en un producto existente) y omite talla+color repetida');
select is((select price || '/' || coalesce(wholesale_price::text, 'null') from public.products where name = 'Nuevo'),
  '85000/70000', 'catálogo: precios en centavos enteros');
select is((select wholesale_price is null from public.products where name = 'Sin mayorista'), true,
  'catálogo: mayorista opcional queda nulo');
select is((select price_override from public.variants where id = 'b1000000-0000-0000-0000-0000000000a2'), 90000::bigint,
  'catálogo: precio de variante');
select is((select stock from public.variants where id = 'b1000000-0000-0000-0000-000000000001'), 5,
  'catálogo: la variante existente conserva su stock (no se pisa)');
select is((select count(*)::int from public.variants where product_id = 'a1000000-0000-0000-0000-000000000001'), 2,
  'catálogo: el producto existente recibe solo la variante nueva');
select is(
  public.import_catalog('51000000-0000-0000-0000-000000000001', '[]'::jsonb,
    '[{"id":"b1000000-0000-0000-0000-0000000000a1","productId":"a1000000-0000-0000-0000-0000000000a1","size":"M","color":"Azul","stock":5}]'::jsonb),
  '{"products": 0, "variants": 0}'::jsonb, 'catálogo: reintentar no duplica');
select is(
  pg_temp.err($q$select public.import_catalog('51000000-0000-0000-0000-000000000001',
    '[{"id":"a1000000-0000-0000-0000-0000000000b1","name":"Fantasma","category":"X","price":100,"active":true}]'::jsonb,
    '[{"id":"b1000000-0000-0000-0000-0000000000b1","productId":"a1000000-0000-0000-0000-0000000000b1","size":"M","color":"A","stock":-1}]'::jsonb)$q$)
    -- 11.2: import_catalog es SECURITY DEFINER y el error trae además la fila rechazada.
    like 'new row for relation "variants" violates check constraint "variants_stock_check"%',
  true,
  'catálogo: una variante inválida cancela el archivo');
select is((select count(*)::int from public.products where name = 'Fantasma'), 0,
  'catálogo: todo o nada, el producto tampoco entró');
select is(
  pg_temp.err($q$select public.import_catalog('51000000-0000-0000-0000-000000000001', '[]'::jsonb,
    '[{"id":"b1000000-0000-0000-0000-0000000000c1","productId":"a2000000-0000-0000-0000-000000000009","size":"M","color":"A","stock":1}]'::jsonb)$q$)
    ~ 'violates foreign key constraint', true,
  'catálogo: no se pueden colgar variantes de un producto de otra tienda');
select is(pg_temp.err($q$select public.import_catalog('52000000-0000-0000-0000-000000000002', '[]'::jsonb, '[]'::jsonb)$q$),
  'forbidden', 'catálogo: no se puede importar a una tienda ajena');

select pg_temp.reset_role();
select is(pg_temp.err($q$set local role anon; select public.import_catalog('51000000-0000-0000-0000-000000000001', '[]'::jsonb, '[]'::jsonb)$q$)
  ~ 'permission denied', true, 'anon no puede ejecutarlas');

select * from finish();
rollback;
