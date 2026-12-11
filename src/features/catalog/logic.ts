import type { ProductWithVariants } from "../../data";
import { toCents } from "../../domain/money";
import {
  type Product,
  ProductSchema,
  type Variant,
} from "../../domain/schemas";

/**
 * Estado de la prenda (11.4, solo quien administra el catálogo). "" = publicadas (lo que
 * ve todo el mundo); el resto son vistas de trabajo.
 */
export const CATALOG_STATUSES = ["hidden", "no_photo", "out", "low"] as const;
export type CatalogStatus = "" | (typeof CATALOG_STATUSES)[number];

export const CATALOG_STATUS_LABELS: Record<CatalogStatus, string> = {
  "": "Publicadas",
  hidden: "Ocultas",
  no_photo: "Sin foto",
  out: "Agotadas",
  low: "Stock bajo",
};

/** `?estado=` de la URL → estado válido (lo desconocido = publicadas). */
export function parseCatalogStatus(value: string | null): CatalogStatus {
  return (CATALOG_STATUSES as readonly string[]).includes(value ?? "")
    ? (value as CatalogStatus)
    : "";
}

export type CatalogFilters = {
  query: string;
  /** Talla; "" = todas. */
  size: string;
  /** Categoría; "" = todas. */
  category: string;
  /** Color; "" = todos. */
  color: string;
  onlyInStock: boolean;
  /** "" = publicadas. */
  status: CatalogStatus;
};

export const EMPTY_FILTERS: CatalogFilters = {
  query: "",
  size: "",
  category: "",
  color: "",
  onlyInStock: false,
  status: "",
};

export type StockLevel = "out" | "last" | "low" | "ok";

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];

/** Minúsculas y sin acentos, para comparar texto. */
export function normalizeText(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Tallas de letra en orden natural, luego las numéricas de menor a mayor. */
export function compareSizes(a: string, b: string): number {
  const ia = SIZE_ORDER.indexOf(a.toUpperCase());
  const ib = SIZE_ORDER.indexOf(b.toUpperCase());
  if (ia !== -1 || ib !== -1) {
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  }
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return a.localeCompare(b, "es");
}

const activeItems = (items: ProductWithVariants[]) =>
  items.filter((i) => i.product.active);

const unique = (values: string[]) => [...new Set(values)];

/** Tallas con stock en todo el catálogo (para los chips). */
export function availableSizes(items: ProductWithVariants[]): string[] {
  return unique(
    activeItems(items).flatMap((i) =>
      i.variants.filter((v) => v.stock > 0).map((v) => v.size),
    ),
  ).sort(compareSizes);
}

export function availableCategories(items: ProductWithVariants[]): string[] {
  return unique(activeItems(items).map((i) => i.product.category)).sort(
    (a, b) => a.localeCompare(b, "es"),
  );
}

export function availableColors(items: ProductWithVariants[]): string[] {
  return unique(
    activeItems(items).flatMap((i) =>
      i.variants.filter((v) => v.stock > 0).map((v) => v.color),
    ),
  ).sort((a, b) => a.localeCompare(b, "es"));
}

export type ProductSummary = {
  totalStock: number;
  level: StockLevel;
  /** Colores con stock, sin repetir. */
  colors: string[];
};

export function summarizeProduct({
  variants,
}: ProductWithVariants): ProductSummary {
  const inStock = variants.filter((v) => v.stock > 0);
  const totalStock = inStock.reduce((sum, v) => sum + v.stock, 0);
  const level: StockLevel =
    totalStock === 0
      ? "out"
      : totalStock === 1
        ? "last"
        : totalStock <= 3
          ? "low"
          : "ok";
  return { totalStock, level, colors: unique(inStock.map((v) => v.color)) };
}

export function filterProducts(
  items: ProductWithVariants[],
  f: CatalogFilters,
): ProductWithVariants[] {
  const q = normalizeText(f.query);
  return items.filter((item) => {
    const { product, variants } = item;
    if (f.status === "hidden" ? product.active : !product.active) return false;
    if (f.status === "no_photo" && product.photoUrl) return false;
    if (f.status === "out" && summarizeProduct(item).level !== "out") {
      return false;
    }
    if (
      f.status === "low" &&
      !["last", "low"].includes(summarizeProduct(item).level)
    ) {
      return false;
    }
    if (
      q &&
      !normalizeText(product.name).includes(q) &&
      !normalizeText(product.category).includes(q)
    ) {
      return false;
    }
    if (f.category && product.category !== f.category) return false;
    if (f.size || f.color) {
      // Talla y color deben coincidir en la misma variante con stock.
      return variants.some(
        (v) =>
          v.stock > 0 &&
          (!f.size || v.size === f.size) &&
          (!f.color || v.color === f.color),
      );
    }
    if (f.onlyInStock) return variants.some((v) => v.stock > 0);
    return true;
  });
}

/** Cantidad de filtros activos en el sheet (categoría, color y estado). */
export function sheetFilterCount(f: CatalogFilters): number {
  return (f.category ? 1 : 0) + (f.color ? 1 : 0) + (f.status ? 1 : 0);
}

export function hasActiveFilters(f: CatalogFilters): boolean {
  return Boolean(
    f.query.trim() ||
      f.size ||
      f.category ||
      f.color ||
      f.onlyInStock ||
      f.status,
  );
}

export type VariantMatrixData = {
  sizes: string[];
  colors: string[];
  /** Variante por talla y color; `undefined` si esa combinación no existe. */
  cell: (size: string, color: string) => Variant | undefined;
};

export function buildVariantMatrix(variants: Variant[]): VariantMatrixData {
  const sizes = [...new Set(variants.map((v) => v.size))].sort(compareSizes);
  const colors = [...new Set(variants.map((v) => v.color))].sort((a, b) =>
    a.localeCompare(b, "es"),
  );
  const byKey = new Map(variants.map((v) => [`${v.size}|${v.color}`, v]));
  return {
    sizes,
    colors,
    cell: (size, color) => byKey.get(`${size}|${color}`),
  };
}

/**
 * Lo que hay en stock para compartir: color → tallas ordenadas (colores en orden alfabético).
 * Las variantes agotadas no aparecen; sin ninguna, la lista queda vacía.
 */
export function inStockColors(
  variants: readonly Variant[],
): Array<{ color: string; sizes: string[] }> {
  const byColor = new Map<string, string[]>();
  for (const v of variants) {
    if (v.stock <= 0) continue;
    const sizes = byColor.get(v.color) ?? [];
    if (!sizes.includes(v.size)) sizes.push(v.size);
    byColor.set(v.color, sizes);
  }
  return [...byColor.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "es"))
    .map(([color, sizes]) => ({ color, sizes: sizes.sort(compareSizes) }));
}

export function totalStock(variants: Variant[]): number {
  return variants.reduce((sum, v) => sum + v.stock, 0);
}

const COLOR_SWATCHES: Record<string, string> = {
  negro: "#171717",
  blanco: "#ffffff",
  azul: "#2563eb",
  beige: "#d9c3a0",
  verde: "#16a34a",
  gris: "#9ca3af",
  vino: "#7f1d3a",
  caqui: "#a89968",
  rojo: "#dc2626",
  rosa: "#f472b6",
  amarillo: "#facc15",
  morado: "#7c3aed",
  naranja: "#f97316",
  celeste: "#7dd3fc",
  marrón: "#78350f",
  marron: "#78350f",
  crema: "#f5ecd7",
};

/** Color CSS para el indicador; `null` si no hay equivalente (ej. "Floral"). */
export function colorSwatch(name: string): string | null {
  return COLOR_SWATCHES[name.trim().toLowerCase()] ?? null;
}

export const SIZE_PRESETS = {
  Letra: ["XS", "S", "M", "L", "XL"],
  Número: ["28", "30", "32", "34", "36"],
} as const;

export const COLOR_PRESETS = [
  "Negro",
  "Blanco",
  "Azul",
  "Rojo",
  "Beige",
  "Verde",
  "Gris",
  "Rosa",
];

/**
 * Combinaciones talla × color. Las variantes ya existentes se conservan tal
 * cual (id y stock), así que editar nunca duplica; las nuevas reciben
 * `initialStock`. Las que ya no están seleccionadas se descartan.
 */
export function generateVariants({
  productId,
  sizes,
  colors,
  initialStock = 0,
  existing = [],
  newId = () => crypto.randomUUID(),
}: {
  productId: string;
  sizes: string[];
  colors: string[];
  initialStock?: number;
  existing?: Variant[];
  newId?: () => string;
}): Variant[] {
  const byKey = new Map(existing.map((v) => [`${v.size}|${v.color}`, v]));
  const out: Variant[] = [];
  for (const color of colors) {
    for (const size of [...sizes].sort(compareSizes)) {
      out.push(
        byKey.get(`${size}|${color}`) ?? {
          id: newId(),
          productId,
          size,
          color,
          stock: initialStock,
        },
      );
    }
  }
  return out;
}

export type ProductFormValues = {
  name: string;
  category: string;
  price: string;
  wholesalePrice: string;
};

export type ProductFormErrors = Partial<
  Record<"name" | "category" | "price" | "wholesalePrice" | "variants", string>
>;

function parseMoney(text: string, required: string, invalid: string) {
  if (!text.trim()) return { error: required };
  try {
    const cents = toCents(text);
    return cents > 0 ? { cents } : { error: invalid };
  } catch {
    return { error: invalid };
  }
}

/** Valida el formulario con los esquemas zod; mensajes en español. */
export function validateProductForm(
  values: ProductFormValues,
  variants: Variant[],
):
  | { ok: true; product: Omit<Product, "id" | "createdAt"> }
  | { ok: false; errors: ProductFormErrors } {
  const errors: ProductFormErrors = {};
  const price = parseMoney(
    values.price,
    "Escribe el precio",
    "Precio inválido",
  );
  if ("error" in price) errors.price = price.error;
  let wholesale: number | undefined;
  if (values.wholesalePrice.trim()) {
    const w = parseMoney(values.wholesalePrice, "", "Precio inválido");
    if ("error" in w) errors.wholesalePrice = w.error;
    else wholesale = w.cents;
  }
  const parsed = ProductSchema.omit({ id: true, createdAt: true }).safeParse({
    name: values.name,
    category: values.category,
    price: "cents" in price ? price.cents : 0,
    wholesalePrice: wholesale,
    active: true,
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === "name" || key === "category") errors[key] ??= issue.message;
    }
  }
  if (variants.length === 0)
    errors.variants = "Elige al menos una talla y un color";
  if (Object.keys(errors).length > 0 || !parsed.success)
    return { ok: false, errors };
  return { ok: true, product: parsed.data };
}
