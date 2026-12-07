#!/usr/bin/env python3
"""Genera src/data/supabase/types.ts con la forma de `supabase gen types typescript`.

No requiere Docker: lee el esquema de una base PostgreSQL ya migrada.

Uso (con la migración aplicada en una base local):
  psql -d <db> -At -f scripts/db-schema.sql | python3 scripts/gen-db-types.py > src/data/supabase/types.ts

Cuando se pueda usar Docker + Supabase CLI, `npm run db:types` produce lo equivalente
y este script deja de ser necesario.
"""
import json
import sys

data = json.load(sys.stdin)
TS = {
    "uuid": "string", "text": "string", "bpchar": "string", "varchar": "string",
    "timestamptz": "string", "timestamp": "string", "date": "string",
    "int2": "number", "int4": "number", "int8": "number", "numeric": "number",
    "bool": "boolean", "jsonb": "Json", "json": "Json",
}
enums = data["enums"]
tables: dict[str, list[dict]] = {}
for c in data["columns"]:
    tables.setdefault(c["table_name"], []).append(c)

def ts(c):
    udt = c["udt_name"]
    if udt.startswith("_"):
        return TS.get(udt[1:], "string") + "[]"
    if udt in enums:
        return f'Database["public"]["Enums"]["{udt}"]'
    return TS[udt]

out = ['export type Json =', '  | string', '  | number', '  | boolean', '  | null',
       '  | { [key: string]: Json | undefined }', '  | Json[];', '',
       '// Generado por scripts/gen-db-types.py a partir de supabase/migrations (mismo formato que',
       '// `npm run db:types`, que lo reemplazará cuando haya Docker). No editar a mano.', '',
       'export type Database = {', '  public: {', '    Tables: {']
for t in sorted(tables):
    cols = tables[t]
    out.append(f'      {t}: {{')
    for kind in ("Row", "Insert", "Update"):
        out.append(f'        {kind}: {{')
        for c in cols:
            nullable = c["is_nullable"] == "YES"
            has_default = c["column_default"] is not None
            typ = ts(c) + (" | null" if nullable else "")
            opt = "" if kind == "Row" else ("?" if (kind == "Update" or nullable or has_default) else "")
            out.append(f'          {c["column_name"]}{opt}: {typ};')
        out.append('        };')
    rels = [f for f in (data["fks"] or []) if f["tbl"] == t]
    if rels:
        out.append('        Relationships: [')
        for f in rels:
            out += ['          {', f'            foreignKeyName: "{f["name"]}";',
                    f'            columns: {json.dumps(f["cols"])};',
                    f'            isOneToOne: {"true" if f["one_to_one"] else "false"};',
                    f'            referencedRelation: "{f["ref"]}";',
                    f'            referencedColumns: {json.dumps(f["refcols"])};', '          },']
        out.append('        ];')
    else:
        out.append('        Relationships: [];')
    out.append('      };')
out += ['    };', '    Views: { [_ in never]: never };', '    Functions: { [_ in never]: never };', '    Enums: {']
for name in sorted(enums):
    out.append(f'      {name}: ' + " | ".join(json.dumps(v) for v in enums[name]) + ';')
out += ['    };', '    CompositeTypes: { [_ in never]: never };', '  };', '};', '',
        'type PublicSchema = Database["public"];', '',
        'export type Tables<T extends keyof PublicSchema["Tables"]> =',
        '  PublicSchema["Tables"][T]["Row"];',
        'export type TablesInsert<T extends keyof PublicSchema["Tables"]> =',
        '  PublicSchema["Tables"][T]["Insert"];',
        'export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =',
        '  PublicSchema["Tables"][T]["Update"];',
        'export type Enums<T extends keyof PublicSchema["Enums"]> =',
        '  PublicSchema["Enums"][T];', '']
print("\n".join(out))
