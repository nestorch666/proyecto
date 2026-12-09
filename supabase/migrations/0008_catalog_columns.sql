-- 9.2 · Catálogo público: solo columnas y valores nuevos (sin funciones ni acceso anónimo).
--
-- Las funciones públicas (`public_catalog`, `submit_catalog_request`), los límites
-- anti-spam y la forma de marcar una solicitud como vista llegan en 0009 (tarea 9.5).
-- Aquí solo se agrega lo que el dominio ya tiene, para que `schema.test.ts` siga
-- alineado con `domain/schemas.ts`.
--
-- Nota: el valor 'catalogo' del enum NO se usa en esta migración (Postgres no permite
-- usar un valor de enum recién agregado dentro de la misma transacción).

-- ----------------------------------------------------------------- Enums

alter type public.order_channel add value 'catalogo';

-- Presentaciones de venta: unidad, tercio (3), media docena (6) y docena (12).
create type public.catalog_pack as enum ('unit', 'third', 'half_dozen', 'dozen');

-- ---------------------------------------------------------------- Ajustes

alter table public.settings
  -- Catálogo público apagado por defecto.
  add column catalog_enabled boolean not null default false,
  -- Link del catálogo: /c/<slug>. Único entre tiendas; null = sin definir.
  add column slug text unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 40),
  -- WhatsApp de la tienda (E.164) para "Avisar por WhatsApp" desde el catálogo.
  add column whatsapp_phone text
    check (whatsapp_phone ~ '^\+[0-9]{8,15}$');

-- Las personas de la tienda pueden editar estos ajustes (el resto de columnas ya lo permitían).
grant update (catalog_enabled, slug, whatsapp_phone) on public.settings to authenticated;

-- ---------------------------------------------------------------- Pedidos

alter table public.orders
  -- Solicitudes del catálogo: quién la envió (aunque ya sea cliente guardado).
  add column contact_name text
    check (length(btrim(contact_name)) between 2 and 60),
  add column contact_phone text
    check (contact_phone ~ '^\+[0-9]{8,15}$'),
  -- Cuándo la vio alguien de la tienda; null = nueva.
  add column seen_at timestamptz;

alter table public.order_items
  -- Presentación elegida y cuántas; qty = pack_count × unidades de la presentación.
  add column pack public.catalog_pack,
  add column pack_count integer check (pack_count between 1 and 20),
  add constraint order_items_pack_consistent check (
    (pack is null and pack_count is null)
    or (
      pack is not null and pack_count is not null
      and qty = pack_count * case pack
        when 'unit' then 1
        when 'third' then 3
        when 'half_dozen' then 6
        when 'dozen' then 12
      end
    )
  );
