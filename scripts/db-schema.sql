select json_build_object(
 'columns', (select json_agg(c order by c.table_name, c.ordinal_position) from (
   select table_name, column_name, ordinal_position, is_nullable, column_default, data_type, udt_name
   from information_schema.columns where table_schema='public') c),
 'fks', (select json_agg(f) from (
   select con.conname as name, cl.relname as tbl, ref.relname as ref,
     (select json_agg(a.attname order by k.ord) from unnest(con.conkey) with ordinality k(attnum,ord) join pg_attribute a on a.attrelid=con.conrelid and a.attnum=k.attnum) as cols,
     (select json_agg(a.attname order by k.ord) from unnest(con.confkey) with ordinality k(attnum,ord) join pg_attribute a on a.attrelid=con.confrelid and a.attnum=k.attnum) as refcols,
     exists(select 1 from pg_constraint u where u.conrelid=con.conrelid and u.contype in ('u','p') and u.conkey::int[]=con.conkey::int[]) as one_to_one
   from pg_constraint con join pg_class cl on cl.oid=con.conrelid join pg_class ref on ref.oid=con.confrelid join pg_namespace n on n.oid=cl.relnamespace
   where con.contype='f' and n.nspname='public' order by cl.relname, con.conname) f),
 'enums', (select json_object_agg(t.typname, t.vals) from (
   select e.typname, json_agg(v.enumlabel order by v.enumsortorder) vals from pg_type e join pg_enum v on v.enumtypid=e.oid join pg_namespace n on n.oid=e.typnamespace where n.nspname='public' group by e.typname) t)
);
