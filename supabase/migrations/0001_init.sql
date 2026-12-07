-- 0001_init · esquema inicial del CRM (Etapa 2, tarea 8.1)
--
-- Refleja el modelo de dominio de `src/domain/schemas.ts` (el mock define el
-- comportamiento correcto):
--   · Dinero SIEMPRE en centavos enteros (bigint), nunca numeric/float.
--   · Los enums repiten ORDER_STATUSES, ORDER_CHANNELS y PAYMENT_METHODS.
--   · Cada tabla de negocio lleva `store_id` (multi-tienda); las relaciones entre
--     tablas son compuestas (store_id, id) para que una fila nunca apunte a otra
--     tienda.
--   · RLS queda ACTIVADA en todas las tablas sin políticas: nadie accede hasta que
--     0002_rls.sql (8.2) las defina. Las funciones atómicas (apartar, entregar,
--     cancelar, abonar, número de pedido) llegan en 0003_rpc.sql (8.2).

-- ------------------------------------------------------------------ Enums

create type public.order_status as enum (
  'inquiry', 'quoted', 'reserved', 'delivered', 'cancelled'
);
create type public.order_channel as enum (
  'whatsapp', 'instagram', 'facebook', 'tienda'
);
create type public.payment_method as enum (
  'efectivo', 'transferencia', 'pago_movil', 'otro'
);
create type public.member_role as enum ('owner', 'seller');

-- ---------------------------------------------------------- updated_at

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------- Tiendas

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  -- Zona horaria IANA: define "hoy" en las métricas (8.7).
  timezone text not null default 'America/Managua',
  -- Último número de pedido emitido; lo incrementa la RPC de 8.2 (correlativo por tienda).
  last_order_number integer not null default 0 check (last_order_number >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.store_members (
  store_id uuid not null references public.stores (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (store_id, user_id)
);
create index store_members_user_idx on public.store_members (user_id);

-- Ajustes: una fila por tienda, 1:1 con StoreSettingsSchema.
create table public.settings (
  store_id uuid primary key references public.stores (id) on delete cascade,
  store_name text not null check (length(btrim(store_name)) > 0),
  currency char(3) not null default 'NIO',
  locale text not null default 'es-NI' check (length(locale) >= 2),
  default_delivery_fee bigint not null default 0 check (default_delivery_fee >= 0),
  whatsapp_template text not null default '',
  reservation_days integer not null default 7 check (reservation_days >= 1),
  payment_info text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- --------------------------------------------------------------- Catálogo

create table public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  category text not null check (length(btrim(category)) > 0),
  -- Ruta del archivo en Storage (8.4) o URL; opcional.
  photo_url text,
  price bigint not null check (price >= 0),
  wholesale_price bigint check (wholesale_price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, id)
);
create index products_store_created_idx on public.products (store_id, created_at desc);
create index products_store_category_idx on public.products (store_id, category);

create table public.variants (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  product_id uuid not null,
  size text not null check (length(btrim(size)) > 0),
  color text not null check (length(btrim(color)) > 0),
  stock integer not null default 0 check (stock >= 0),
  price_override bigint check (price_override >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, id),
  unique (product_id, size, color),
  foreign key (store_id, product_id)
    references public.products (store_id, id) on delete cascade
);
create index variants_product_idx on public.variants (product_id);
-- Alerta de stock bajo (≤ 2) del panel de Inicio.
create index variants_low_stock_idx on public.variants (store_id, stock) where stock <= 2;

-- --------------------------------------------------------------- Clientes

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  -- E.164, igual que CustomerSchema.
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  usual_size text check (usual_size is null or length(btrim(usual_size)) > 0),
  tags text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, id),
  -- Un teléfono es único por tienda (DuplicatePhoneError del contrato).
  unique (store_id, phone)
);
create index customers_store_name_idx on public.customers (store_id, lower(name));
create index customers_tags_idx on public.customers using gin (tags);

-- ---------------------------------------------------------------- Pedidos

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  -- Correlativo por tienda; se muestra como "#0042" (formato en el cliente).
  number integer not null check (number >= 1),
  customer_id uuid,
  status public.order_status not null default 'quoted',
  channel public.order_channel not null default 'whatsapp',
  delivery_fee bigint not null default 0 check (delivery_fee >= 0),
  discount bigint not null default 0 check (discount >= 0),
  total bigint not null check (total >= 0),
  paid_amount bigint not null default 0 check (paid_amount >= 0),
  -- Fecha límite del apartado.
  due_date timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status_changed_at timestamptz not null default now(),
  unique (store_id, id),
  unique (store_id, number),
  -- Si se borra el cliente, el pedido se conserva sin cliente.
  foreign key (store_id, customer_id)
    references public.customers (store_id, id) on delete set null (customer_id)
);
create index orders_store_status_idx on public.orders (store_id, status, created_at desc);
create index orders_store_created_idx on public.orders (store_id, created_at desc);
create index orders_customer_idx on public.orders (store_id, customer_id);
create index orders_reserved_due_idx on public.orders (store_id, due_date) where status = 'reserved';
create index orders_delivered_changed_idx on public.orders (store_id, status_changed_at desc) where status = 'delivered';

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  order_id uuid not null,
  variant_id uuid not null,
  -- Posición dentro del pedido (conserva el orden de las líneas).
  position smallint not null default 0,
  -- Snapshot: el pedido no cambia aunque cambie el catálogo.
  product_name text not null,
  size text not null,
  color text not null,
  unit_price bigint not null check (unit_price >= 0),
  qty integer not null check (qty >= 1),
  created_at timestamptz not null default now(),
  foreign key (store_id, order_id)
    references public.orders (store_id, id) on delete cascade,
  -- Una variante vendida no se puede borrar (conserva el historial).
  foreign key (store_id, variant_id)
    references public.variants (store_id, id) on delete restrict
);
create index order_items_order_idx on public.order_items (order_id, position);
-- "Tallas más consultadas": agrega por talla los items de pedidos recientes.
create index order_items_store_size_idx on public.order_items (store_id, size);
create index order_items_variant_idx on public.order_items (variant_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  order_id uuid not null,
  amount bigint not null check (amount > 0),
  method public.payment_method not null default 'efectivo',
  created_at timestamptz not null default now(),
  foreign key (store_id, order_id)
    references public.orders (store_id, id) on delete cascade
);
create index payments_order_idx on public.payments (order_id, created_at);
create index payments_store_created_idx on public.payments (store_id, created_at desc);

-- --------------------------------------------------------- Triggers updated_at

create trigger stores_set_updated_at before update on public.stores
  for each row execute function public.set_updated_at();
create trigger settings_set_updated_at before update on public.settings
  for each row execute function public.set_updated_at();
create trigger products_set_updated_at before update on public.products
  for each row execute function public.set_updated_at();
create trigger variants_set_updated_at before update on public.variants
  for each row execute function public.set_updated_at();
create trigger customers_set_updated_at before update on public.customers
  for each row execute function public.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------- RLS
-- Activada sin políticas = denegar todo. Las políticas por membresía llegan en 8.2.

alter table public.stores enable row level security;
alter table public.store_members enable row level security;
alter table public.settings enable row level security;
alter table public.products enable row level security;
alter table public.variants enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
