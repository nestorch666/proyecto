-- 0010_member_roles · rol "administradora de catálogo" (Etapa 5, tarea 11.1)
--
-- Para pegar en el SQL Editor de Supabase y ejecutar SOLO (antes de 0011_staff_access.sql).
-- Postgres no deja usar un valor nuevo de un enum en la misma transacción en que se agrega,
-- por eso va en un archivo aparte (igual que 0008 con el canal 'catalogo').
--
-- Roles después de esta migración:
--   owner            dueña: todo, incluidos usuarios, ajustes e historial
--   catalog_manager  administra el catálogo (prendas, fotos, tallas, colores, precios, stock)
--   seller           vende (clientes y pedidos); el catálogo solo lo consulta

alter type public.member_role add value if not exists 'catalog_manager';
