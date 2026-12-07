-- 0005_storage · fotos de prendas (Etapa 2, tarea 8.4)
--
-- Bucket `product-photos`, PÚBLICO para lectura: la foto se manda a clientes por
-- WhatsApp, así que la URL debe abrir sin sesión. Los nombres de archivo llevan un
-- UUID aleatorio (no se pueden adivinar ni listar sin sesión). Para escribir hay que
-- ser miembro de la tienda: la primera carpeta de la ruta es el id de la tienda
-- (`<store_id>/<archivo>.webp`).
--
-- El cliente comprime a WebP ≤ 1200 px antes de subir; el límite de 1 MiB y los tipos
-- permitidos son una segunda barrera en el servidor.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-photos', 'product-photos', true, 1048576,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- ¿Puede la persona autenticada escribir en esta carpeta de tienda? Falso (sin error)
-- si la primera carpeta no es un UUID.
create function public.can_write_store_photo(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (storage.foldername(p_object_name))[1]
         ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.is_store_member(((storage.foldername(p_object_name))[1])::uuid)
    else false
  end
$$;
revoke all on function public.can_write_store_photo(text) from public, anon, authenticated;
grant execute on function public.can_write_store_photo(text) to authenticated, service_role;

create policy product_photos_insert_member on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-photos' and public.can_write_store_photo(name));

create policy product_photos_update_member on storage.objects
  for update to authenticated
  using (bucket_id = 'product-photos' and public.can_write_store_photo(name))
  with check (bucket_id = 'product-photos' and public.can_write_store_photo(name));

create policy product_photos_delete_member on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-photos' and public.can_write_store_photo(name));

-- Leer (listar) objetos del bucket: solo la propia tienda. La URL pública no lo necesita.
create policy product_photos_select_member on storage.objects
  for select to authenticated
  using (bucket_id = 'product-photos' and public.can_write_store_photo(name));
