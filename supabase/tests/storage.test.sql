-- Pruebas (pgTAP) · 8.4: fotos en Storage; solo se escribe en la carpeta de la propia tienda.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'a@test.dev'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'b@test.dev');
insert into public.stores (id) values
  ('51000000-0000-0000-0000-000000000001'),
  ('52000000-0000-0000-0000-000000000002');
-- Rol explícito: desde 11.1 el rol por defecto es 'seller'.
insert into public.store_members (store_id, user_id, role) values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'owner'),
  ('52000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'owner');
-- Foto previa de la tienda 2 (creada como administrador).
insert into storage.objects (bucket_id, name, owner_id) values
  ('product-photos', '52000000-0000-0000-0000-000000000002/ajena.webp', null);

create function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
declare v_msg text;
begin execute p_sql; return 'ok';
exception when others then get stacked diagnostics v_msg = message_text; return v_msg;
end $$;
grant execute on all functions in schema pg_temp to public;

-- Configuración del bucket
select is((select public from storage.buckets where id = 'product-photos'), true, 'bucket público (la URL se comparte por WhatsApp)');
select is((select file_size_limit from storage.buckets where id = 'product-photos'), 1048576::bigint, 'límite de 1 MiB');
select is((select allowed_mime_types from storage.buckets where id = 'product-photos'), array['image/webp', 'image/jpeg', 'image/png'], 'solo imágenes web');

-- Dueña de la tienda 1
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
select is(pg_temp.err($$ insert into storage.objects (bucket_id, name) values ('product-photos', '51000000-0000-0000-0000-000000000001/foto.webp') $$), 'ok', 'sube a la carpeta de su tienda');
select is(pg_temp.err($$ insert into storage.objects (bucket_id, name) values ('product-photos', '52000000-0000-0000-0000-000000000002/mia.webp') $$) like '%row-level security%', true, 'no sube a la carpeta de otra tienda');
select is(pg_temp.err($$ insert into storage.objects (bucket_id, name) values ('product-photos', 'suelta.webp') $$) like '%row-level security%', true, 'no sube fuera de una carpeta de tienda');
select is(pg_temp.err($$ insert into storage.objects (bucket_id, name) values ('product-photos', 'no-uuid/foto.webp') $$) like '%row-level security%', true, 'carpeta que no es UUID: denegado sin error de cast');
select is(pg_temp.err($$ insert into storage.objects (bucket_id, name) values ('otro-bucket', '51000000-0000-0000-0000-000000000001/x.webp') $$) like '%row-level security%', true, 'no escribe en otros buckets');
select is((select count(*)::int from storage.objects where bucket_id = 'product-photos'), 1, 'lista solo las fotos de su tienda');
-- Intentos de borrar/mover la foto ajena: o no afectan filas o Storage lo rechaza.
select ok(pg_temp.err($$ delete from storage.objects where name like '52000000%' $$) is not null, 'intento de borrar foto ajena');
select ok(pg_temp.err($$ update storage.objects set name = '51000000-0000-0000-0000-000000000001/x.webp' where name like '52000000%' $$) is not null, 'intento de mover foto ajena');
reset role;
select is((select count(*)::int from storage.objects where name = '52000000-0000-0000-0000-000000000002/ajena.webp'), 1, 'la foto de otra tienda sigue intacta');
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');

-- Sin sesión
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-00000000000a');
reset role;
set local role anon;
select is(pg_temp.err($$ insert into storage.objects (bucket_id, name) values ('product-photos', '51000000-0000-0000-0000-000000000001/anon.webp') $$) like '%row-level security%' or pg_temp.err($$ select 1 from storage.objects limit 1 $$) like '%permission denied%', true, 'anon no escribe');

select * from finish();
rollback;
