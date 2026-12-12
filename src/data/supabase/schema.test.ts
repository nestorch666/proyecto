import { describe, expect, it } from "vitest";
import {
  CATALOG_LIMITS,
  CATALOG_PACK_UNITS,
  CATALOG_PACKS,
  type CatalogPack,
  CustomerSchema,
  ORDER_CHANNELS,
  ORDER_STATUSES,
  type OrderChannel,
  OrderSchema,
  type OrderStatus,
  PAYMENT_METHODS,
  type PaymentMethod,
  PaymentSchema,
  ProductSchema,
  StoreSettingsSchema,
  VariantSchema,
} from "../../domain/schemas";
import { RESERVED_SLUGS } from "../../features/publicCatalog/logic";
import type { Database, Enums } from "./types";

/**
 * 8.1 · El esquema SQL debe seguir al dominio: estos tests leen las migraciones y
 * fallan si un enum, una tabla o una columna se desalinean de `domain/schemas.ts`.
 */

const files = import.meta.glob("../../../supabase/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;
const sql = Object.keys(files)
  .sort()
  .map((k) => files[k])
  .join("\n");
const typesSource = import.meta.glob("./types.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const TABLES = [
  "stores",
  "store_members",
  "settings",
  "products",
  "variants",
  "customers",
  "orders",
  "order_items",
  "payments",
] as const;

/** Tablas del personal (Etapa 5): no son del dominio de negocio pero sí de la tienda. */
const STAFF_TABLES = ["store_invitations", "activity_log"] as const;

const snakeToCamel = (s: string) =>
  s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** Cuerpo de `create table public.<name> ( ... );` */
function tableBody(name: string): string {
  const start = sql.indexOf(`create table public.${name} (`);
  if (start < 0) throw new Error(`Falta la tabla ${name}`);
  const end = sql.indexOf("\n);", start);
  return sql.slice(start, end);
}

/** Columnas agregadas después con `alter table public.<name> ... add column <col>`. */
function addedColumnsOf(name: string): string[] {
  const cols: string[] = [];
  const stmt = new RegExp(`alter table public\\.${name}\\b([^;]*);`, "g");
  for (const m of sql.replace(/--.*$/gm, "").matchAll(stmt)) {
    for (const c of (m[1] ?? "").matchAll(
      /add column (?:if not exists )?(\w+)/g,
    )) {
      cols.push(c[1] as string);
    }
  }
  return cols;
}

function columnsOf(name: string): string[] {
  const skip =
    /^(primary|unique|foreign|constraint|check|create|references|on)\b/i;
  return [...createdColumnsOf(name, skip), ...addedColumnsOf(name)];
}

function createdColumnsOf(name: string, skip: RegExp): string[] {
  return tableBody(name)
    .split("\n")
    .slice(1)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("--") && !skip.test(l))
    .map((l) => l.split(/\s+/)[0])
    .filter((c): c is string => /^[a-z_]+$/.test(c ?? ""));
}

function enumValues(name: string): string[] {
  const m = sql.match(
    new RegExp(`create type public\\.${name} as enum \\(([^)]*)\\)`),
  );
  if (!m?.[1]) throw new Error(`Falta el enum ${name}`);
  const values = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1] as string);
  // Valores agregados después con `alter type public.<name> add value '<v>'`.
  const added = sql.matchAll(
    new RegExp(
      `alter type public\\.${name} add value (?:if not exists )?'([^']+)'`,
      "g",
    ),
  );
  for (const a of added) values.push(a[1] as string);
  return values;
}

// Comprobación en tiempo de compilación: los enums generados == las uniones de zod.
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const enumsMatchDomain: [
  Equal<Enums<"order_status">, OrderStatus>,
  Equal<Enums<"order_channel">, OrderChannel>,
  Equal<Enums<"payment_method">, PaymentMethod>,
  Equal<Enums<"catalog_pack">, CatalogPack>,
] = [true, true, true, true];

describe("8.1 · migración 0001_init", () => {
  it("los enums repiten los del dominio (mismo orden)", () => {
    expect(enumValues("order_status")).toEqual([...ORDER_STATUSES]);
    expect(enumValues("order_channel")).toEqual([...ORDER_CHANNELS]);
    expect(enumValues("catalog_pack")).toEqual([...CATALOG_PACKS]);
    expect(enumValues("payment_method")).toEqual([...PAYMENT_METHODS]);
    expect(enumsMatchDomain).toEqual([true, true, true, true]);
  });

  it("crea las 9 tablas de negocio y la de invitaciones del personal (11.1)", () => {
    const created = [...sql.matchAll(/create table public\.(\w+) \(/g)].map(
      (m) => m[1],
    );
    expect(created.sort()).toEqual([...TABLES, ...STAFF_TABLES].sort());
  });

  it("toda tabla de negocio lleva store_id", () => {
    for (const t of TABLES) {
      expect(columnsOf(t), t).toContain(t === "stores" ? "id" : "store_id");
    }
  });

  it("RLS activada en todas las tablas y con política de lectura por miembro", () => {
    for (const t of TABLES) {
      expect(sql, t).toContain(
        `alter table public.${t} enable row level security;`,
      );
      expect(sql, t).toMatch(
        new RegExp(
          `create policy ${t}_select_member\\s+on public\\.${t}\\s+for select\\s+to authenticated`,
        ),
      );
    }
    // Ninguna política para anon ni public, y ninguna abierta a todos.
    expect(sql).not.toMatch(/create policy[^;]*\bto\s+(anon|public)\b/i);
    expect(sql).not.toMatch(/using\s*\(\s*true\s*\)/i);
  });

  it("las tablas con updated_at tienen su trigger", () => {
    for (const t of TABLES) {
      const has = columnsOf(t).includes("updated_at");
      expect(sql.includes(`create trigger ${t}_set_updated_at`), t).toBe(has);
    }
  });

  it("dinero en bigint (centavos enteros), nunca numeric ni float", () => {
    // Solo el esquema de tablas (0001): las RPC usan numeric únicamente para
    // analizar JSON y redondear porcentajes, y siempre guardan bigint.
    const initKey = Object.keys(files).find((k) => k.includes("0001_init"));
    const code = (initKey ? files[initKey] : "").replace(/--.*$/gm, "");
    expect(code).not.toMatch(
      /\b(numeric|decimal|real|double precision|float)\b/i,
    );
    for (const col of [
      "price",
      "total",
      "paid_amount",
      "amount",
      "unit_price",
    ]) {
      expect(sql).toMatch(new RegExp(`\\b${col} bigint`));
    }
  });
});

describe("8.1 · alineación con los esquemas zod", () => {
  const cases: [string, readonly string[], string, string[]][] = [
    ["products", Object.keys(ProductSchema.shape), "products", []],
    ["variants", Object.keys(VariantSchema.shape), "variants", []],
    ["customers", Object.keys(CustomerSchema.shape), "customers", []],
    // `items` vive en order_items.
    ["orders", Object.keys(OrderSchema.shape), "orders", ["items"]],
    ["payments", Object.keys(PaymentSchema.shape), "payments", []],
    ["settings", Object.keys(StoreSettingsSchema.shape), "settings", []],
  ];

  for (const [label, zodKeys, table, derived] of cases) {
    it(`${label}: cada campo de dominio tiene su columna`, () => {
      const columns = columnsOf(table).map(snakeToCamel);
      for (const key of zodKeys.filter((k) => !derived.includes(k))) {
        expect(columns, `${table}.${key}`).toContain(key);
      }
    });
  }

  it("order_items guarda el snapshot y la cantidad del OrderItem", () => {
    expect(columnsOf("order_items").map(snakeToCamel)).toEqual(
      expect.arrayContaining([
        "variantId",
        "productName",
        "size",
        "color",
        "unitPrice",
        "qty",
        "pack",
        "packCount",
      ]),
    );
  });
});

describe("8.1 · types.ts", () => {
  const source = Object.values(typesSource)[0] ?? "";

  it("declara las mismas tablas que la migración", () => {
    const from = source.indexOf("  public: {");
    const to = source.indexOf("Views: {", from);
    const names = [...source.slice(from, to).matchAll(/^ {6}(\w+): \{/gm)].map(
      (x) => x[1],
    );
    expect(names.sort()).toEqual([...TABLES, ...STAFF_TABLES].sort());
  });

  it("las filas generadas tienen las columnas de la migración", () => {
    const row: keyof Database["public"]["Tables"] = "orders";
    expect(source).toContain(`${row}: {`);
    for (const col of columnsOf("orders")) {
      expect(source, col).toContain(`${col}: `);
    }
  });

  it("las RPC de pedidos son SECURITY DEFINER, con search_path fijo y solo para authenticated", () => {
    const rpc = sql.replace(/--.*$/gm, "");
    const fns = [
      "create_order(uuid, jsonb)",
      "update_order(uuid, jsonb)",
      "transition_order(uuid, public.order_status)",
      "add_payment(uuid, bigint, public.payment_method)",
    ];
    for (const sig of fns) {
      const name = sig.slice(0, sig.indexOf("("));
      const def = new RegExp(
        `create function public\\.${name}\\([\\s\\S]*?security definer\\s+set search_path = ''`,
      );
      expect(rpc, name).toMatch(def);
      expect(rpc, name).toContain(
        `revoke all on function public.${sig} from public, anon, authenticated;`,
      );
      expect(rpc, name).toContain(
        `grant execute on function public.${sig} to authenticated, service_role;`,
      );
    }
  });
});

describe("9.5 · catálogo público (0009)", () => {
  const rpc = sql.replace(/--.*$/gm, "");
  const source = Object.values(typesSource)[0] ?? "";
  const number = (re: RegExp) => Number(rpc.match(re)?.[1]);

  const definer = (name: string) =>
    new RegExp(
      `create function public\\.${name}\\([\\s\\S]*?security definer\\s+set search_path = ''`,
    );

  it("las 2 funciones públicas son SECURITY DEFINER y las únicas abiertas a anon", () => {
    const open = [
      "public_catalog(text)",
      "submit_catalog_request(text, jsonb)",
    ];
    for (const sig of open) {
      const name = sig.slice(0, sig.indexOf("("));
      expect(rpc, name).toMatch(definer(name));
      expect(rpc, name).toContain(
        `revoke all on function public.${sig} from public, anon, authenticated;`,
      );
      expect(rpc, name).toContain(
        `grant execute on function public.${sig} to anon, authenticated, service_role;`,
      );
    }
    // Ninguna otra función concede `anon`.
    const grants = [
      ...rpc.matchAll(/grant execute on function ([^\n]+?) to ([^;]+);/g),
    ];
    const toAnon = grants
      .filter((g) => /\banon\b/.test(g[2] ?? ""))
      .map((g) => g[1]);
    expect(toAnon.sort()).toEqual([
      "public.public_catalog(text)",
      "public.submit_catalog_request(text, jsonb)",
    ]);
  });

  it("mark_order_seen y set_order_customer son solo para la tienda", () => {
    for (const sig of [
      "mark_order_seen(uuid)",
      "set_order_customer(uuid, uuid)",
    ]) {
      const name = sig.slice(0, sig.indexOf("("));
      expect(rpc, name).toMatch(definer(name));
      expect(rpc, name).toContain(
        `grant execute on function public.${sig} to authenticated, service_role;`,
      );
    }
  });

  it("las palabras reservadas del link son las mismas que en el dominio", () => {
    const list = rpc.match(
      /settings_slug_not_reserved check \(\s*slug is null or slug <> all \(array\[([^\]]+)\]/,
    )?.[1];
    const sqlWords = [...(list ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(sqlWords.sort()).toEqual([...RESERVED_SLUGS].sort());
  });

  it("los límites de la solicitud coinciden con CATALOG_LIMITS", () => {
    expect(number(/c_max_lines constant integer := (\d+)/)).toBe(
      CATALOG_LIMITS.maxLines,
    );
    expect(number(/c_max_units constant integer := (\d+)/)).toBe(
      CATALOG_LIMITS.maxUnits,
    );
    expect(number(/c_phone_per_hour constant integer := (\d+)/)).toBe(
      CATALOG_LIMITS.perPhonePerHour,
    );
    expect(number(/c_store_per_hour constant integer := (\d+)/)).toBe(
      CATALOG_LIMITS.perStorePerHour,
    );
    expect(rpc).toContain(
      `length(v_name) < ${CATALOG_LIMITS.nameMin} or length(v_name) > ${CATALOG_LIMITS.nameMax}`,
    );
    // 1 a 20 presentaciones por línea.
    expect(CATALOG_LIMITS.maxPackCount).toBe(20);
    expect(rpc).toContain("'^([1-9]|1[0-9]|20)$'");
  });

  it("las unidades por presentación coinciden con CATALOG_PACK_UNITS", () => {
    const body = rpc.match(
      /create function app_private\.pack_units[\s\S]*?\$\$;?\s*select case[\s\S]*?end\s*\$\$/,
    )?.[0];
    const units = Object.fromEntries(
      [...(body ?? "").matchAll(/when '(\w+)' then (\d+)/g)].map((m) => [
        m[1],
        Number(m[2]),
      ]),
    );
    expect(units).toEqual(CATALOG_PACK_UNITS);
  });

  it("types.ts declara las 4 funciones nuevas", () => {
    for (const fn of [
      "mark_order_seen",
      "public_catalog",
      "set_order_customer",
      "submit_catalog_request",
    ]) {
      expect(source, fn).toContain(`${fn}: {`);
    }
  });
});

describe("11.1 · personal autorizado (0010 y 0011)", () => {
  it("roles y estados del personal", () => {
    expect(enumValues("member_role")).toEqual([
      "owner",
      "seller",
      "catalog_manager",
    ]);
    expect(enumValues("member_status")).toEqual(["active", "suspended"]);
    expect(enumValues("invitation_status")).toEqual([
      "pending",
      "accepted",
      "revoked",
    ]);
  });

  it("store_members suma estado, correo y quién invitó; los tipos lo reflejan", () => {
    const cols = columnsOf("store_members");
    for (const c of ["status", "email", "invited_by", "updated_at"]) {
      expect(cols).toContain(c);
    }
    type Member = Database["public"]["Tables"]["store_members"]["Row"];
    const row: Pick<Member, "status" | "email"> = {
      status: "active",
      email: null,
    };
    expect(row.status).toBe("active");
  });

  it("store_invitations: RLS, solo lectura para la dueña y sin escritura directa", () => {
    expect(sql).toContain(
      "alter table public.store_invitations enable row level security;",
    );
    expect(sql).toMatch(
      /create policy store_invitations_select_owner on public\.store_invitations\s+for select to authenticated\s+using \(public\.is_store_owner\(store_id\)\)/,
    );
    expect(sql).toContain(
      "revoke insert, update, delete on table public.store_members from authenticated;",
    );
  });

  it("las funciones del personal existen en los tipos", () => {
    type Fn = keyof Database["public"]["Functions"];
    const fns: Fn[] = [
      "invite_member",
      "revoke_invitation",
      "set_member_role",
      "suspend_member",
      "reactivate_member",
      "remove_member",
      "accept_invitation",
      "my_access",
      "can_manage_catalog",
    ];
    for (const f of fns) {
      expect(sql).toMatch(new RegExp(`create function public\\.${f}\\(`));
    }
  });
});

describe("11.2 · historial de actividad (0012)", () => {
  it("activity_log: RLS, solo la dueña lee y el cliente no escribe", () => {
    expect(sql).toContain(
      "alter table public.activity_log enable row level security;",
    );
    expect(sql).toContain(
      "revoke all on table public.activity_log from anon, authenticated;",
    );
    expect(sql).toContain(
      "grant select on table public.activity_log to authenticated;",
    );
    expect(sql).toMatch(
      /create policy activity_log_select_owner on public\.activity_log\s+for select to authenticated\s+using \(public\.is_store_owner\(store_id\)\)/,
    );
    const cols = columnsOf("activity_log");
    for (const c of ["actor_id", "actor_email", "action", "details"]) {
      expect(cols).toContain(c);
    }
  });

  it("triggers en prendas, variantes, ajustes y personal", () => {
    for (const t of [
      "products",
      "variants",
      "settings",
      "store_members",
      "store_invitations",
    ]) {
      expect(sql).toMatch(
        new RegExp(
          `create trigger ${t}_log_activity after [a-z ]+ on public\\.${t}`,
        ),
      );
    }
  });
});
