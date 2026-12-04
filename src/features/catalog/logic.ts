import type { ProductWithVariants } from "../../data";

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
