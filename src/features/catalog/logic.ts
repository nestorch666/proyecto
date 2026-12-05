import type { ProductWithVariants } from "../../data";
import type { Variant } from "../../domain/schemas";

export type CatalogFilters = {
  query: string;
  /** Talla; "" = todas. */
  size: string;
  /** Categoría; "" = todas. */
  category: string;
  /** Color; "" = todos. */
  color: string;
  onlyInStock: boolean;
};

export const EMPTY_FILTERS: CatalogFilters = {
  query: "",
  size: "",
  category: "",
  color: "",
  onlyInStock: false,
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
  return items.filter(({ product, variants }) => {
    if (!product.active) return false;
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

/** Cantidad de filtros activos en el sheet (categoría y color). */
export function sheetFilterCount(f: CatalogFilters): number {
  return (f.category ? 1 : 0) + (f.color ? 1 : 0);
}

export function hasActiveFilters(f: CatalogFilters): boolean {
  return Boolean(
    f.query.trim() || f.size || f.category || f.color || f.onlyInStock,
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
