-- Dataset aleatorio reproducible para metrics-parity.sh (args: tz, seed). No se ejecuta con `db reset`.
select setseed(:seed);
delete from auth.users where id = 'eeeeeeee-0000-0000-0000-00000000000e';
insert into auth.users (id, aud, role, email) values ('eeeeeeee-0000-0000-0000-00000000000e','authenticated','authenticated','par@test.dev');
delete from public.stores where id = 'ee000000-0000-0000-0000-000000000001';
insert into public.stores (id, timezone) values ('ee000000-0000-0000-0000-000000000001', :'tz');
insert into public.store_members (store_id, user_id) values ('ee000000-0000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-00000000000e');
insert into public.products (id, store_id, name, category, price, active)
select gen_random_uuid(), 'ee000000-0000-0000-0000-000000000001', (array['Camisa','Falda','Jean','Vestido','Gorra','Chaqueta'])[1 + i % 6] || ' ' || i, 'C', 1000 + i * 100, random() > 0.2
from generate_series(1, 12) i;
insert into public.variants (id, store_id, product_id, size, color, stock)
select gen_random_uuid(), p.store_id, p.id, s, c, floor(random() * 6)::int
from public.products p cross join unnest(array['XS','S','M','L','XL','28','30','32']) s cross join unnest(array['Azul','Negro']) c
where p.store_id = 'ee000000-0000-0000-0000-000000000001' and random() < 0.5;
-- 120 pedidos: creados hasta hace 12 días, a cualquier hora (incluye cerca de medianoche local)
insert into public.orders (id, store_id, number, status, total, paid_amount, created_at, status_changed_at, due_date)
select gen_random_uuid(), 'ee000000-0000-0000-0000-000000000001', i, st, total, paid, created, changed,
       case when st = 'reserved' and random() < 0.85 then now() + ((random() * 8 - 3) * interval '1 day') end
from (
  select i, (array['inquiry','quoted','reserved','reserved','delivered','delivered','cancelled'])[1 + floor(random() * 7)::int]::public.order_status st,
         total, (case when random() < 0.7 then floor(random() * (total + 1)) else total + floor(random() * 500) end)::bigint paid,
         created, created + (random() * interval '3 days') changed
  from (select i, (1000 + floor(random() * 90000))::bigint total, now() - (random() * interval '12 days') created from generate_series(1, 120) i) b
) t;
update public.orders set status_changed_at = least(status_changed_at, now()) where store_id = 'ee000000-0000-0000-0000-000000000001';
insert into public.order_items (store_id, order_id, variant_id, product_name, size, color, unit_price, qty)
select o.store_id, o.id, v.id, 'x', v.size, v.color, 1000, 1 + floor(random() * 4)::int
from public.orders o
cross join lateral (select * from public.variants v2 where v2.store_id = o.store_id order by random() limit 1 + floor(random() * 3)::int) v
where o.store_id = 'ee000000-0000-0000-0000-000000000001';
