import type { Variant } from "../../domain/schemas";

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL", "U"];

/** Ordena tallas: letras por escala conocida, números de menor a mayor. */
export function compareSizes(a: string, b: string): number {
  const ia = SIZE_ORDER.indexOf(a.toUpperCase());
  const ib = SIZE_ORDER.indexOf(b.toUpperCase());
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return a.localeCompare(b, "es");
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
