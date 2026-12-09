import { CATALOG_PACK_LABELS } from "../../domain/labels";
import {
  CATALOG_LIMITS,
  CATALOG_PACK_UNITS,
  type CatalogPack,
  type CatalogRequest,
  type CatalogRequestItem,
  CatalogRequestItemSchema,
  CatalogRequestSchema,
  type PublicProduct,
  type PublicVariant,
} from "../../domain/schemas";
import { normalizePhone } from "../../lib/phone";
import { compareSizes, normalizeText } from "../catalog/logic";

/** Unidades (prendas) que trae una presentación. */
export function packUnits(pack: CatalogPack): number {
  return CATALOG_PACK_UNITS[pack];
}

/** Prendas de una línea: cuántas presentaciones × unidades de cada una. */
export function itemUnits(
  item: Pick<CatalogRequestItem, "pack" | "packCount">,
): number {
  return item.packCount * packUnits(item.pack);
}

/** Prendas de toda la solicitud. */
export function totalUnits(
  items: ReadonlyArray<Pick<CatalogRequestItem, "pack" | "packCount">>,
): number {
  return items.reduce((sum, it) => sum + itemUnits(it), 0);
}

/**
 * Texto de cantidad: "1 unidad", "3 unidades", "1 tercio (3 u.)",
 * "2 docenas (24 u.)". Solo "unidad" va sin paréntesis (ya es la cantidad).
 */
export function describeQuantity(
  item: Pick<CatalogRequestItem, "pack" | "packCount">,
): string {
  const label = CATALOG_PACK_LABELS[item.pack];
  const noun = item.packCount === 1 ? label.singular : label.plural;
  const base = `${item.packCount} ${noun}`;
  return item.pack === "unit" ? base : `${base} (${itemUnits(item)} u.)`;
}

/** Misma prenda = misma variante y misma presentación. */
function sameLine(a: CatalogRequestItem, b: CatalogRequestItem): boolean {
  return a.variantId === b.variantId && a.pack === b.pack;
}

export type AddResult = { items: CatalogRequestItem[]; ok: boolean };

/**
 * "Mi selección": agrega una línea. Si ya existe la misma talla/color con la
 * misma presentación, suma las cantidades. No pasa de {@link CATALOG_LIMITS}
 * (líneas, cantidad por línea y unidades totales): en ese caso `ok = false`
 * y la selección queda igual.
 */
export function addToSelection(
  items: ReadonlyArray<CatalogRequestItem>,
  add: CatalogRequestItem,
): AddResult {
  const unchanged = { items: [...items], ok: false };
  if (!Number.isInteger(add.packCount) || add.packCount < 1) return unchanged;

  const index = items.findIndex((it) => sameLine(it, add));
  const next = items.map((it) => ({ ...it }));
  if (index >= 0) {
    const current = next[index] as CatalogRequestItem;
    current.packCount += add.packCount;
  } else {
    if (items.length >= CATALOG_LIMITS.maxLines) return unchanged;
    next.push({ ...add });
  }
  const changed = index >= 0 ? (next[index] as CatalogRequestItem) : add;
  if (changed.packCount > CATALOG_LIMITS.maxPackCount) return unchanged;
  if (totalUnits(next) > CATALOG_LIMITS.maxUnits) return unchanged;
  return { items: next, ok: true };
}

/** Cambia la cantidad de una línea (acotada); `packCount < 1` la quita. */
export function setLineCount(
  items: ReadonlyArray<CatalogRequestItem>,
  index: number,
  packCount: number,
): CatalogRequestItem[] {
  const target = items[index];
  if (!target) return [...items];
  if (packCount < 1) return items.filter((_, i) => i !== index);
  const count = Math.min(Math.floor(packCount), CATALOG_LIMITS.maxPackCount);
  const next = items.map((it, i) =>
    i === index ? { ...it, packCount: count } : it,
  );
  // Si se pasa del total, se queda con lo que cabe en esa línea.
  const others = totalUnits(next.filter((_, i) => i !== index));
  const room = Math.floor(
    (CATALOG_LIMITS.maxUnits - others) / packUnits(target.pack),
  );
  const fit = Math.max(1, Math.min(count, room));
  return next.map((it, i) => (i === index ? { ...it, packCount: fit } : it));
}

export type RequestForm = {
  name: string;
  phone: string;
  items: ReadonlyArray<CatalogRequestItem>;
  /** Campo trampa. */
  website?: string;
};

export type RequestValidation =
  | { ok: true; data: CatalogRequest }
  | { ok: false; bot: boolean; errors: Record<string, string> };

/**
 * Valida el formulario del catálogo: normaliza el teléfono a E.164 y aplica los
 * límites. Con el campo trampa lleno responde `bot: true` (se descarta sin avisar).
 */
export function validateCatalogRequest(form: RequestForm): RequestValidation {
  if ((form.website ?? "").trim() !== "") {
    return { ok: false, bot: true, errors: {} };
  }
  const errors: Record<string, string> = {};
  const phone = normalizePhone(form.phone);
  const parsed = CatalogRequestSchema.safeParse({
    name: form.name,
    phone: phone ?? "",
    items: form.items,
    website: "",
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] === "items" ? "items" : String(issue.path[0]);
      errors[key] ??= issue.message;
    }
  }
  if (!parsed.success) return { ok: false, bot: false, errors };
  return { ok: true, data: parsed.data };
}

// ------------------------------------------------------------------
// Link de la tienda (slug)
// ------------------------------------------------------------------

export const SLUG_MIN = 3;
export const SLUG_MAX = 40;

/** Palabras que chocan con rutas de la app y no pueden ser un link de tienda. */
export const RESERVED_SLUGS: ReadonlyArray<string> = [
  "acceso",
  "bienvenida",
  "catalogo",
  "cotizar",
  "pedidos",
  "clientes",
  "ajustes",
  "dev",
  "c",
  "admin",
  "api",
  "assets",
  "icons",
  "demo",
];

/** "Moda Ána & Co" → "moda-ana-co" (sin acentos, minúsculas, guiones). */
export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, "");
}

/** Devuelve el mensaje de error del link, o `null` si es válido. */
export function validateSlug(slug: string): string | null {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return "Usa solo letras minúsculas, números y guiones";
  }
  if (slug.length < SLUG_MIN) return `Mínimo ${SLUG_MIN} caracteres`;
  if (slug.length > SLUG_MAX) return `Máximo ${SLUG_MAX} caracteres`;
  if (RESERVED_SLUGS.includes(slug)) return "Ese nombre no está disponible";
  return null;
}

// ------------------------------------------------------------------
// Pantalla pública: textos, filtros y selección guardada (9.3)
// ------------------------------------------------------------------

/** "1 prenda" / "24 prendas". */
export function describeUnits(units: number): string {
  return `${units} ${units === 1 ? "prenda" : "prendas"}`;
}

/** Texto del chip de presentación: "Unidad", "Tercio · 3", "Docena · 12". */
export function packChipLabel(pack: CatalogPack): string {
  const { singular, units } = CATALOG_PACK_LABELS[pack];
  const name = singular.charAt(0).toUpperCase() + singular.slice(1);
  return units === 1 ? name : `${name} · ${units}`;
}

export type PublicFilters = { query: string; size: string };
export const EMPTY_PUBLIC_FILTERS: PublicFilters = { query: "", size: "" };

/** ¿Tiene al menos una talla/color disponible? */
export function isProductAvailable(product: PublicProduct): boolean {
  return product.variants.some((v) => v.available);
}

/** Tallas disponibles en todo el catálogo, en orden natural (para los chips). */
export function publicSizes(products: ReadonlyArray<PublicProduct>): string[] {
  const sizes = new Set<string>();
  for (const p of products) {
    for (const v of p.variants) if (v.available) sizes.add(v.size);
  }
  return [...sizes].sort(compareSizes);
}

/** Búsqueda por nombre o categoría (sin acentos) y filtro de talla disponible. */
export function filterPublicProducts(
  products: ReadonlyArray<PublicProduct>,
  filters: PublicFilters,
): PublicProduct[] {
  const q = normalizeText(filters.query);
  return products.filter((p) => {
    if (
      q &&
      !normalizeText(p.name).includes(q) &&
      !normalizeText(p.category).includes(q)
    ) {
      return false;
    }
    if (filters.size) {
      return p.variants.some((v) => v.available && v.size === filters.size);
    }
    return true;
  });
}

export type ColorGroup = {
  color: string;
  /** Tallas del color en orden natural. */
  variants: PublicVariant[];
  /** Tiene alguna talla disponible. */
  available: boolean;
};

/** Variantes agrupadas por color (en orden de aparición) con las tallas ordenadas. */
export function groupByColor(
  variants: ReadonlyArray<PublicVariant>,
): ColorGroup[] {
  const groups = new Map<string, PublicVariant[]>();
  for (const v of variants) {
    const list = groups.get(v.color) ?? [];
    list.push(v);
    groups.set(v.color, list);
  }
  return [...groups].map(([color, list]) => {
    const sorted = [...list].sort((a, b) => compareSizes(a.size, b.size));
    return {
      color,
      variants: sorted,
      available: sorted.some((v) => v.available),
    };
  });
}

/** Color que arranca marcado: el primero con alguna talla disponible. */
export function firstAvailableColor(
  groups: ReadonlyArray<ColorGroup>,
): string | undefined {
  return groups.find((g) => g.available)?.color;
}

/** Talla que arranca marcada: solo si el color tiene exactamente una disponible. */
export function onlyAvailableSize(group: ColorGroup | undefined): string {
  const open = group?.variants.filter((v) => v.available) ?? [];
  return open.length === 1 ? (open[0]?.size ?? "") : "";
}

export type CatalogVariantInfo = {
  product: PublicProduct;
  variant: PublicVariant;
};

/** Índice variante → prenda, para mostrar "Mi selección" sin volver a buscar. */
export function indexCatalog(
  products: ReadonlyArray<PublicProduct>,
): Map<string, CatalogVariantInfo> {
  const index = new Map<string, CatalogVariantInfo>();
  for (const product of products) {
    for (const variant of product.variants) {
      index.set(variant.id, { product, variant });
    }
  }
  return index;
}

/**
 * Lee la selección guardada en el navegador. Si el texto está dañado o no
 * cumple los límites, descarta lo inválido en vez de romper la pantalla.
 */
export function parseStoredSelection(raw: string | null): CatalogRequestItem[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const valid: CatalogRequestItem[] = [];
  for (const entry of data) {
    const parsed = CatalogRequestItemSchema.safeParse(entry);
    if (parsed.success) valid.push(parsed.data);
  }
  // Re-agregar una por una aplica los límites y junta las repetidas.
  return valid.reduce<CatalogRequestItem[]>(
    (acc, item) => addToSelection(acc, item).items,
    [],
  );
}

/** Mensaje claro cuando no se puede agregar más (ver `addToSelection`). */
export const SELECTION_LIMIT_MESSAGE = `Máximo ${CATALOG_LIMITS.maxLines} prendas distintas, ${CATALOG_LIMITS.maxPackCount} por presentación y ${CATALOG_LIMITS.maxUnits} prendas en total.`;
