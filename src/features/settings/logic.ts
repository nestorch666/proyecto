import type { ProductWithVariants } from "../../data/repositories";
import { toCents } from "../../domain/money";
import {
  CUSTOMER_BASE_TAGS,
  type Customer,
  CustomerSchema,
  type Product,
  ProductSchema,
  type Variant,
  VariantSchema,
} from "../../domain/schemas";
import {
  CURRENCY_OPTIONS,
  MAX_RESERVATION_DAYS,
  MIN_RESERVATION_DAYS,
  type SettingsFormValues,
} from "../../domain/settings";
import { normalizePhone } from "../../lib/phone";
import { buildQuoteMessage } from "../../lib/whatsapp";
import { slugify, validateSlug } from "../publicCatalog/logic";
import { parseMoneyInput } from "../quote/logic";

/** Marcadores de la plantilla, con su significado (se muestran como chips). */
export const TEMPLATE_PLACEHOLDERS = [
  { key: "cliente", hint: "Nombre del cliente" },
  { key: "tienda", hint: "Nombre de la tienda" },
  { key: "items", hint: "Lista de prendas" },
  { key: "total", hint: "Total a pagar" },
  { key: "delivery", hint: "Costo de delivery" },
  { key: "descuento", hint: "Descuento aplicado" },
  { key: "apartado", hint: "Días de apartado" },
  { key: "pago", hint: "Datos de pago" },
] as const;

/** Lo que edita el formulario: campos de texto, el delivery se escribe en moneda. */
export type SettingsForm = Omit<
  SettingsFormValues,
  "reservationDays" | "slug" | "whatsappPhone"
> & {
  /** Texto del campo, ej. "60" o "60,50". */
  defaultDeliveryFee: string;
  reservationDays: number;
  /** Link del catálogo; "" = sin definir. */
  slug: string;
  /** WhatsApp de la tienda como lo escribe la persona; "" = sin definir. */
  whatsappPhone: string;
};

export type SettingsErrors = Partial<
  Record<
    | "storeName"
    | "defaultDeliveryFee"
    | "reservationDays"
    | "slug"
    | "whatsappPhone",
    string
  >
>;

export function localeForCurrency(code: string): string | undefined {
  return CURRENCY_OPTIONS.find((c) => c.code === code)?.locale;
}

/** Centavos → texto del campo ("60" o "60.5"), sin ceros de más. */
export function centsToInput(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

export function validateSettingsForm(
  form: SettingsForm,
):
  | { ok: true; value: SettingsFormValues & { defaultDeliveryFee: number } }
  | { ok: false; errors: SettingsErrors } {
  const errors: SettingsErrors = {};
  if (form.storeName.trim() === "") {
    errors.storeName = "Escribe el nombre de la tienda";
  }
  const fee = form.defaultDeliveryFee.trim();
  if (fee !== "" && !/^\d+([.,]\d{0,2})?$/.test(fee)) {
    errors.defaultDeliveryFee = "Escribe un monto válido, ej. 60";
  }
  if (
    !Number.isInteger(form.reservationDays) ||
    form.reservationDays < MIN_RESERVATION_DAYS ||
    form.reservationDays > MAX_RESERVATION_DAYS
  ) {
    errors.reservationDays = `Entre ${MIN_RESERVATION_DAYS} y ${MAX_RESERVATION_DAYS} días`;
  }
  const slug = form.slug.trim().toLowerCase();
  if (slug === "") {
    if (form.catalogEnabled) errors.slug = "Escribe el link de tu catálogo";
  } else {
    const slugError = validateSlug(slug);
    if (slugError) errors.slug = slugError;
  }
  const phoneText = form.whatsappPhone.trim();
  const whatsappPhone = phoneText === "" ? null : normalizePhone(phoneText);
  if (phoneText !== "" && !whatsappPhone) {
    errors.whatsappPhone = "Revisa el número de WhatsApp";
  }
  const locale = localeForCurrency(form.currency);
  if (!locale) errors.storeName ??= "Moneda no disponible";
  if (Object.keys(errors).length > 0 || !locale) return { ok: false, errors };

  return {
    ok: true,
    value: {
      storeName: form.storeName.trim(),
      currency: form.currency,
      locale,
      defaultDeliveryFee: parseMoneyInput(fee),
      reservationDays: form.reservationDays,
      whatsappTemplate: form.whatsappTemplate,
      paymentInfo: form.paymentInfo.trim(),
      catalogEnabled: form.catalogEnabled,
      slug: slug === "" ? undefined : slug,
      whatsappPhone: whatsappPhone ?? undefined,
    },
  };
}

/** Link sugerido desde el nombre de la tienda; "" si no sale uno válido. */
export function suggestSlug(storeName: string): string {
  const base = slugify(storeName);
  if (base === "") return "";
  if (validateSlug(base) === null) return base;
  const withSuffix = slugify(`${base}-tienda`);
  return validateSlug(withSuffix) === null ? withSuffix : "";
}

/** Dirección pública del catálogo: `<origen>/c/<slug>`. */
export function catalogUrl(origin: string, slug: string): string {
  return `${origin.replace(/\/+$/, "")}/c/${slug}`;
}

/** Mensaje para compartir el link del catálogo. */
export function catalogShareMessage(storeName: string, url: string): string {
  return `Mira el catálogo de ${storeName.trim() || "nuestra tienda"} 👗 ${url}`;
}

/** Inserta `{key}` en la posición del cursor (o reemplaza la selección). */
export function insertPlaceholder(
  text: string,
  key: string,
  start: number,
  end: number,
): { text: string; cursor: number } {
  const token = `{${key}}`;
  const from = Math.max(0, Math.min(start, text.length));
  const to = Math.max(from, Math.min(end, text.length));
  return {
    text: text.slice(0, from) + token + text.slice(to),
    cursor: from + token.length,
  };
}

/** Vista previa de la plantilla con una cotización de ejemplo. */
export function previewTemplate(
  form: Pick<
    SettingsFormValues,
    | "whatsappTemplate"
    | "storeName"
    | "currency"
    | "locale"
    | "paymentInfo"
    | "reservationDays"
  >,
): string {
  return buildQuoteMessage({
    template: form.whatsappTemplate,
    storeName: form.storeName.trim() || "Tu tienda",
    customerName: "María Pérez",
    lines: [
      {
        name: "Jean mom fit",
        size: "M",
        color: "Azul",
        qty: 2,
        unitPrice: 85_000,
        lineTotal: 170_000,
      },
      {
        name: "Camiseta básica",
        size: "L",
        color: "Negro",
        qty: 1,
        unitPrice: 35_000,
        lineTotal: 35_000,
      },
    ],
    deliveryFee: 6_000,
    discount: 0,
    total: 211_000,
    currency: form.currency,
    locale: form.locale,
    reservationDays: form.reservationDays,
    paymentInfo: form.paymentInfo,
  });
}

// ============================================================ 8.8 · Importación CSV

/** Tope por archivo (el mismo que valida la base de datos). */
export const IMPORT_MAX_ROWS = 2000;
const MAX_CENTS = 100_000_000_000;
const MAX_STOCK = 1_000_000;

/** Problema de una fila; `row` es el número de fila de la hoja (la cabecera es la 1). */
export type ImportIssue = { row: number; message: string };

type ImportBase = {
  /** Filas de datos leídas (sin cabecera ni filas vacías). */
  totalRows: number;
  /** Error que impide importar el archivo completo (cabecera, tamaño). */
  fileError?: string;
  /** Filas inválidas: se omiten. */
  errors: ImportIssue[];
  /** Filas repetidas en el archivo o ya existentes: se omiten. */
  duplicates: ImportIssue[];
};

export type CatalogImportPlan = ImportBase & {
  /** Productos nuevos a crear. */
  products: Product[];
  /** Variantes nuevas (de productos nuevos o ya existentes). */
  variants: Variant[];
  /** Variantes que se agregan a productos que ya estaban en el catálogo. */
  addedToExisting: number;
};

export type CustomersImportPlan = ImportBase & { customers: Customer[] };

type PlanOptions = { newId?: () => string; now?: () => Date };

/** Bytes de un archivo a texto: UTF-8 y, si no lo es (Excel antiguo), Windows-1252. */
export function decodeCsvBytes(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Lee un CSV: separador `,` `;` o tabulador (se detecta), comillas, saltos de línea en campos y BOM. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let i = 0;
  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };
  while (i < text.length) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (ch === delimiter) endCell();
    else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      endRow();
    } else if (ch === "\n") endRow();
    else cell += ch;
    i++;
  }
  if (cell !== "" || row.length > 0) endRow();
  return rows;
}

function detectDelimiter(text: string): string {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && ch in counts) counts[ch] = (counts[ch] ?? 0) + 1;
  }
  const best = (Object.entries(counts) as [string, number][]).sort(
    (a, b) => b[1] - a[1],
  )[0];
  return best && best[1] > 0 ? best[0] : ",";
}

/** Texto a clave de comparación: sin acentos, minúsculas y espacios simples. */
function key(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const headerKey = (h: string) =>
  key(h)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

type ColumnSpec = Record<
  string,
  { label: string; aliases: string[]; required: boolean }
>;

const CATALOG_COLUMNS = {
  name: {
    label: "producto",
    aliases: ["producto", "nombre", "articulo"],
    required: true,
  },
  category: { label: "categoria", aliases: ["categoria"], required: true },
  price: {
    label: "precio",
    aliases: ["precio", "precio_base"],
    required: true,
  },
  wholesale: {
    label: "precio_mayorista",
    aliases: ["precio_mayorista", "mayorista"],
    required: false,
  },
  size: { label: "talla", aliases: ["talla"], required: true },
  color: { label: "color", aliases: ["color"], required: true },
  stock: {
    label: "stock",
    aliases: ["stock", "cantidad", "existencias"],
    required: false,
  },
  override: {
    label: "precio_variante",
    aliases: ["precio_variante", "precio_especial"],
    required: false,
  },
} satisfies ColumnSpec;

const CUSTOMER_COLUMNS = {
  name: { label: "nombre", aliases: ["nombre", "cliente"], required: true },
  phone: {
    label: "telefono",
    aliases: ["telefono", "celular", "whatsapp", "movil"],
    required: true,
  },
  size: {
    label: "talla_usual",
    aliases: ["talla_usual", "talla"],
    required: false,
  },
  tags: { label: "etiquetas", aliases: ["etiquetas", "tags"], required: false },
  notes: { label: "notas", aliases: ["notas", "nota"], required: false },
} satisfies ColumnSpec;

type Resolved<S extends ColumnSpec> =
  | { ok: true; index: Record<keyof S, number> }
  | { ok: false; error: string };

function resolveColumns<S extends ColumnSpec>(
  header: string[],
  spec: S,
): Resolved<S> {
  const keys = header.map(headerKey);
  const index = {} as Record<keyof S, number>;
  const missing: string[] = [];
  for (const [name, col] of Object.entries(spec) as [
    keyof S & string,
    S[string],
  ][]) {
    const at = keys.findIndex((h) => col.aliases.includes(h));
    index[name] = at;
    if (at === -1 && col.required) missing.push(col.label);
  }
  if (missing.length > 0) {
    return {
      ok: false,
      error: `Falta la columna ${missing.join(", ")}. Descarga la plantilla para ver el formato.`,
    };
  }
  return { ok: true, index };
}

/**
 * Monto de una celda a centavos enteros (nunca float). Acepta "120", "120.50", "120,50",
 * "1.200,50", "1,200.50" y símbolos de moneda. `null` si no es un monto válido.
 * Un solo separador seguido de exactamente 3 dígitos ("1.200") se lee como miles.
 */
export function parseCsvMoney(raw: string): number | null {
  const s = raw
    .trim()
    .replace(/^[\p{L}$€£\s]+(?=\d)/u, "")
    .replace(/[\p{L}$€£\s]+$/u, "")
    .replace(/\s+/g, "");
  const m = /^(\d+|\d{1,3}(?:[.,]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const whole = (m[1] as string).replace(/[.,]/g, "");
  const cents = toCents(`${whole}.${m[2] ?? "0"}`);
  return cents <= MAX_CENTS ? cents : null;
}

type Cells = { get: (field: string) => string };

function rowReader<S extends ColumnSpec>(
  cells: string[],
  index: Record<keyof S, number>,
): Cells {
  return {
    get: (field) => {
      const at = index[field as keyof S];
      return at >= 0 ? (cells[at] ?? "").trim() : "";
    },
  };
}

function prepare<S extends ColumnSpec>(
  rows: string[][],
  spec: S,
): { error: string } | { index: Record<keyof S, number>; data: string[][] } {
  const [header, ...data] = rows;
  if (!header) return { error: "El archivo está vacío." };
  const columns = resolveColumns(header, spec);
  if (!columns.ok) return { error: columns.error };
  if (data.length === 0)
    return { error: "El archivo no tiene filas de datos." };
  if (data.length > IMPORT_MAX_ROWS) {
    return {
      error: `Máximo ${IMPORT_MAX_ROWS} filas por archivo (trae ${data.length}).`,
    };
  }
  return { index: columns.index, data };
}

function emptyBase(totalRows = 0, fileError?: string): ImportBase {
  return { totalRows, fileError, errors: [], duplicates: [] };
}

const variantKey = (size: string, color: string) =>
  `${key(size)}|${key(color)}`;

/**
 * Plan de importación del catálogo. Cada fila es una variante; las filas con el mismo
 * producto se agrupan (la primera fija categoría y precios). Omite filas inválidas y
 * duplicadas (producto + talla + color, en el archivo o ya en el catálogo); si el producto
 * ya existe, solo se agregan las variantes nuevas y sus precios no se tocan.
 */
export function planCatalogImport(
  rows: string[][],
  existing: ProductWithVariants[],
  options: PlanOptions = {},
): CatalogImportPlan {
  const newId = options.newId ?? (() => crypto.randomUUID());
  const createdAt = (options.now?.() ?? new Date()).toISOString();
  const prepared = prepare(rows, CATALOG_COLUMNS);
  const plan: CatalogImportPlan = {
    ...emptyBase(),
    products: [],
    variants: [],
    addedToExisting: 0,
  };
  if ("error" in prepared) return { ...plan, fileError: prepared.error };
  plan.totalRows = prepared.data.length;

  // Producto ya existente por nombre (el más antiguo si hay repetidos).
  const known = new Map<string, { id: string; variants: Set<string> }>();
  for (const { product, variants } of [...existing].sort((a, b) =>
    a.product.createdAt.localeCompare(b.product.createdAt),
  )) {
    const k = key(product.name);
    if (!known.has(k)) {
      known.set(k, {
        id: product.id,
        variants: new Set(variants.map((v) => variantKey(v.size, v.color))),
      });
    }
  }
  // Productos definidos por el archivo (la primera fila válida manda).
  const fromFile = new Map<
    string,
    { product: Product; firstRow: number; seen: Map<string, number> }
  >();
  const existingSeen = new Map<string, Map<string, number>>();

  prepared.data.forEach((cells, i) => {
    const row = i + 2;
    const c = rowReader(cells, prepared.index);
    const problems: string[] = [];
    const name = c.get("name");
    const category = c.get("category");
    const size = c.get("size");
    const color = c.get("color");
    if (!name) problems.push("falta el producto");
    if (!category) problems.push("falta la categoría");
    if (!size) problems.push("falta la talla");
    if (!color) problems.push("falta el color");

    const price = c.get("price") === "" ? null : parseCsvMoney(c.get("price"));
    if (price === null) {
      problems.push(
        c.get("price") === ""
          ? "falta el precio"
          : `precio inválido «${c.get("price")}»`,
      );
    }
    let wholesale: number | undefined;
    if (c.get("wholesale") !== "") {
      const w = parseCsvMoney(c.get("wholesale"));
      if (w === null)
        problems.push(`precio mayorista inválido «${c.get("wholesale")}»`);
      else wholesale = w;
    }
    let override: number | undefined;
    if (c.get("override") !== "") {
      const o = parseCsvMoney(c.get("override"));
      if (o === null)
        problems.push(`precio de variante inválido «${c.get("override")}»`);
      else override = o;
    }
    let stock = 0;
    if (c.get("stock") !== "") {
      const t = c.get("stock");
      if (/^\d+$/.test(t) && Number(t) <= MAX_STOCK) stock = Number(t);
      else problems.push(`stock inválido «${t}» (entero de 0 en adelante)`);
    }
    if (problems.length > 0 || price === null) {
      plan.errors.push({ row, message: `${capitalize(problems.join("; "))}.` });
      return;
    }

    const productKey = key(name);
    const vKey = variantKey(size, color);
    const label = `${name} · ${size} · ${color}`;

    const already = known.get(productKey);
    if (already) {
      const seen = existingSeen.get(productKey) ?? new Map<string, number>();
      existingSeen.set(productKey, seen);
      if (already.variants.has(vKey)) {
        plan.duplicates.push({
          row,
          message: `${label}: ya está en el catálogo.`,
        });
        return;
      }
      if (seen.has(vKey)) {
        plan.duplicates.push({
          row,
          message: `${label}: repetida (fila ${seen.get(vKey)}).`,
        });
        return;
      }
      seen.set(vKey, row);
      const before = plan.variants.length;
      push(
        plan,
        {
          id: newId(),
          productId: already.id,
          size,
          color,
          stock,
          priceOverride: override,
        },
        row,
        plan.errors,
      );
      if (plan.variants.length > before) plan.addedToExisting++;
      return;
    }

    let group = fromFile.get(productKey);
    if (group) {
      const first = group.product;
      if (
        key(category) !== key(first.category) ||
        price !== first.price ||
        (wholesale ?? null) !== (first.wholesalePrice ?? null)
      ) {
        plan.errors.push({
          row,
          message: `${name}: la categoría o los precios no coinciden con la fila ${group.firstRow}.`,
        });
        return;
      }
      const dup = group.seen.get(vKey);
      if (dup !== undefined) {
        plan.duplicates.push({
          row,
          message: `${label}: repetida (fila ${dup}).`,
        });
        return;
      }
    } else {
      const candidate = ProductSchema.safeParse({
        id: newId(),
        name,
        category,
        price,
        wholesalePrice: wholesale,
        active: true,
        createdAt,
      });
      if (!candidate.success) {
        plan.errors.push({
          row,
          message: `${candidate.error.issues[0]?.message ?? "Producto inválido"}.`,
        });
        return;
      }
      group = { product: candidate.data, firstRow: row, seen: new Map() };
    }

    const before = plan.variants.length;
    push(
      plan,
      {
        id: newId(),
        productId: group.product.id,
        size,
        color,
        stock,
        priceOverride: override,
      },
      row,
      plan.errors,
    );
    if (plan.variants.length === before) return;
    if (!fromFile.has(productKey)) {
      fromFile.set(productKey, group);
      plan.products.push(group.product);
    }
    group.seen.set(vKey, row);
  });
  return plan;
}

function push(
  plan: CatalogImportPlan,
  variant: Variant,
  row: number,
  errors: ImportIssue[],
): void {
  const parsed = VariantSchema.safeParse(variant);
  if (!parsed.success) {
    errors.push({
      row,
      message: `${parsed.error.issues[0]?.message ?? "Variante inválida"}.`,
    });
    return;
  }
  plan.variants.push(parsed.data);
}

const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Plan de importación de clientes. Normaliza el teléfono a E.164 y omite filas inválidas y
 * duplicadas (mismo teléfono en el archivo o ya registrado en la tienda).
 */
export function planCustomersImport(
  rows: string[][],
  existing: Customer[],
  options: PlanOptions = {},
): CustomersImportPlan {
  const newId = options.newId ?? (() => crypto.randomUUID());
  const createdAt = (options.now?.() ?? new Date()).toISOString();
  const prepared = prepare(rows, CUSTOMER_COLUMNS);
  const plan: CustomersImportPlan = { ...emptyBase(), customers: [] };
  if ("error" in prepared) return { ...plan, fileError: prepared.error };
  plan.totalRows = prepared.data.length;

  const registered = new Set(existing.map((c) => c.phone));
  const seen = new Map<string, number>();

  prepared.data.forEach((cells, i) => {
    const row = i + 2;
    const c = rowReader(cells, prepared.index);
    const problems: string[] = [];
    if (!c.get("name")) problems.push("falta el nombre");
    let phone: string | null = null;
    if (c.get("phone") === "") problems.push("falta el teléfono");
    else {
      phone = normalizePhone(c.get("phone"));
      if (!phone) problems.push(`teléfono inválido «${c.get("phone")}»`);
    }
    if (problems.length > 0 || !phone) {
      plan.errors.push({ row, message: `${capitalize(problems.join("; "))}.` });
      return;
    }
    if (registered.has(phone)) {
      plan.duplicates.push({
        row,
        message: `${c.get("name")}: el teléfono ${phone} ya está registrado.`,
      });
      return;
    }
    const first = seen.get(phone);
    if (first !== undefined) {
      plan.duplicates.push({
        row,
        message: `${c.get("name")}: teléfono repetido (fila ${first}).`,
      });
      return;
    }
    const parsed = CustomerSchema.safeParse({
      id: newId(),
      name: c.get("name"),
      phone,
      usualSize: c.get("size") || undefined,
      tags: parseTags(c.get("tags")),
      notes: c.get("notes") || undefined,
      createdAt,
    });
    if (!parsed.success) {
      plan.errors.push({
        row,
        message: `${parsed.error.issues[0]?.message ?? "Cliente inválido"}.`,
      });
      return;
    }
    seen.set(phone, row);
    plan.customers.push(parsed.data);
  });
  return plan;
}

/** "VIP | frecuente, zona norte" → etiquetas base en minúscula, libres tal cual, sin repetir. */
function parseTags(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(/[|;,]/)) {
    const t = part.trim().replace(/\s+/g, " ");
    if (!t) continue;
    const base = CUSTOMER_BASE_TAGS.find((b) => b === key(t));
    const tag = base ?? t;
    if (!out.some((o) => key(o) === key(tag))) out.push(tag);
  }
  return out;
}

/** Plantillas descargables (separador `;`, el que abre bien Excel en español). */
export const CATALOG_TEMPLATE_CSV = [
  "producto;categoria;precio;precio_mayorista;talla;color;stock;precio_variante",
  "Jean mom fit;Jeans;850;700;M;Azul;5;",
  "Jean mom fit;Jeans;850;700;L;Azul;3;",
  "Camiseta básica;Camisetas;350;;M;Negro;10;",
].join("\r\n");

export const CUSTOMERS_TEMPLATE_CSV = [
  "nombre;telefono;talla_usual;etiquetas;notas",
  "María Pérez;8888 1234;M;frecuente|vip;Prefiere entregas por la tarde",
  "Ana López;+505 8777 0000;S;minorista;",
].join("\r\n");
