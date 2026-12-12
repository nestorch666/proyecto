import type { ProductWithVariants } from "../../data";
import { compareSizes, summarizeProduct } from "../catalog/logic";

/** Conteos del catálogo para el panel `/admin` (mismas reglas que los filtros de estado). */
export type CatalogStats = {
  total: number;
  /** Publicadas (visibles en el catálogo público si está activo). */
  active: number;
  hidden: number;
  /** Publicadas sin foto. */
  noPhoto: number;
  /** Publicadas sin ninguna unidad. */
  out: number;
  /** Publicadas con 1 a 3 unidades en total. */
  low: number;
  /** Unidades en existencia (publicadas y ocultas). */
  units: number;
};

export function catalogStats(items: ProductWithVariants[]): CatalogStats {
  const stats: CatalogStats = {
    total: items.length,
    active: 0,
    hidden: 0,
    noPhoto: 0,
    out: 0,
    low: 0,
    units: 0,
  };
  for (const item of items) {
    const { level, totalStock } = summarizeProduct(item);
    stats.units += totalStock;
    if (!item.product.active) {
      stats.hidden++;
      continue;
    }
    stats.active++;
    if (!item.product.photoUrl) stats.noPhoto++;
    if (level === "out") stats.out++;
    if (level === "last" || level === "low") stats.low++;
  }
  return stats;
}

export type CategoryRow = {
  name: string;
  products: number;
  /** Publicadas. */
  active: number;
  units: number;
};

/** Todas las categorías (también las que solo tienen prendas ocultas), por nombre. */
export function categoryRows(items: ProductWithVariants[]): CategoryRow[] {
  const map = new Map<string, CategoryRow>();
  for (const item of items) {
    const name = item.product.category;
    const row = map.get(name) ?? { name, products: 0, active: 0, units: 0 };
    row.products++;
    if (item.product.active) row.active++;
    row.units += summarizeProduct(item).totalStock;
    map.set(name, row);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export type AttributeRow = {
  value: string;
  /** Combinaciones talla × color que lo usan. */
  variants: number;
  /** Prendas distintas. */
  products: number;
  units: number;
};

function attributeRows(
  items: ProductWithVariants[],
  key: "size" | "color",
): AttributeRow[] {
  const map = new Map<string, AttributeRow & { ids: Set<string> }>();
  for (const { product, variants } of items) {
    for (const v of variants) {
      const value = v[key];
      const row = map.get(value) ?? {
        value,
        variants: 0,
        products: 0,
        units: 0,
        ids: new Set<string>(),
      };
      row.variants++;
      row.units += v.stock;
      row.ids.add(product.id);
      map.set(value, row);
    }
  }
  return [...map.values()].map(({ ids, ...row }) => ({
    ...row,
    products: ids.size,
  }));
}

/** Tallas en orden natural (XS, S, M… y luego números). */
export function sizeRows(items: ProductWithVariants[]): AttributeRow[] {
  return attributeRows(items, "size").sort((a, b) =>
    compareSizes(a.value, b.value),
  );
}

/** Colores por nombre. */
export function colorRows(items: ProductWithVariants[]): AttributeRow[] {
  return attributeRows(items, "color").sort((a, b) =>
    a.value.localeCompare(b.value, "es"),
  );
}

export type RenameCheck =
  | { ok: true; to: string; merges: boolean }
  | { ok: false; error: string };

/**
 * Validación del nuevo nombre de una categoría. `merges` = ya existe otra con ese nombre
 * (las prendas se juntan en ella; se avisa antes de confirmar).
 */
export function checkCategoryRename(
  from: string,
  rawTo: string,
  existing: string[],
): RenameCheck {
  const to = rawTo.trim().replace(/\s+/g, " ");
  if (!to) return { ok: false, error: "Escribe el nuevo nombre" };
  if (to.length > 60) return { ok: false, error: "Máximo 60 caracteres" };
  if (to === from) return { ok: false, error: "Es el mismo nombre" };
  return { ok: true, to, merges: existing.some((c) => c !== from && c === to) };
}
