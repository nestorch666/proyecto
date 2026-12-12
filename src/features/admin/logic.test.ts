import { describe, expect, it } from "vitest";
import type { ProductWithVariants } from "../../data";
import {
  catalogStats,
  categoryRows,
  checkCategoryRename,
  colorRows,
  sizeRows,
} from "./logic";

const mk = (
  id: string,
  category: string,
  variants: [string, string, number][],
  opts: { active?: boolean; photo?: boolean } = {},
): ProductWithVariants => ({
  product: {
    id,
    name: id,
    category,
    price: 1000,
    active: opts.active ?? true,
    ...(opts.photo ? { photoUrl: `${id}.jpg` } : {}),
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  variants: variants.map(([size, color, stock], i) => ({
    id: `${id}-${i}`,
    productId: id,
    size,
    color,
    stock,
  })),
});

const items = [
  mk(
    "a",
    "Jeans",
    [
      ["30", "Azul", 5],
      ["M", "Negro", 2],
    ],
    { photo: true },
  ),
  mk("b", "Jeans", [["M", "Azul", 0]]),
  mk("c", "Blusas", [["S", "Blanco", 1]], { photo: true }),
  mk("d", "Vestidos", [["M", "Rojo", 4]], { active: false }),
];

describe("panel /admin · conteos del catálogo", () => {
  it("publicadas, ocultas, sin foto, agotadas, stock bajo y unidades", () => {
    expect(catalogStats(items)).toEqual({
      total: 4,
      active: 3,
      hidden: 1,
      noPhoto: 1,
      out: 1,
      low: 1,
      units: 12,
    });
  });

  it("catálogo vacío", () => {
    expect(catalogStats([]).total).toBe(0);
  });
});

describe("categorías, tallas y colores", () => {
  it("categorías con prendas, publicadas y unidades (incluye las ocultas)", () => {
    expect(categoryRows(items)).toEqual([
      { name: "Blusas", products: 1, active: 1, units: 1 },
      { name: "Jeans", products: 2, active: 2, units: 7 },
      { name: "Vestidos", products: 1, active: 0, units: 4 },
    ]);
  });

  it("tallas en orden natural con combinaciones, prendas y unidades", () => {
    expect(sizeRows(items).map((r) => r.value)).toEqual(["S", "M", "30"]);
    expect(sizeRows(items).find((r) => r.value === "M")).toEqual({
      value: "M",
      variants: 3,
      products: 3,
      units: 6,
    });
  });

  it("colores por nombre", () => {
    expect(colorRows(items).map((r) => r.value)).toEqual([
      "Azul",
      "Blanco",
      "Negro",
      "Rojo",
    ]);
    expect(colorRows(items)[0]).toMatchObject({ products: 2, units: 5 });
  });
});

describe("renombrar categoría", () => {
  const cats = ["Jeans", "Blusas"];
  it("recorta y normaliza espacios", () => {
    expect(
      checkCategoryRename("Jeans", "  Pantalones   de mezclilla ", cats),
    ).toEqual({ ok: true, to: "Pantalones de mezclilla", merges: false });
  });
  it("avisa si se junta con otra existente", () => {
    expect(checkCategoryRename("Jeans", "Blusas", cats)).toMatchObject({
      ok: true,
      merges: true,
    });
  });
  it("vacía, igual o demasiado larga", () => {
    expect(checkCategoryRename("Jeans", " ", cats).ok).toBe(false);
    expect(checkCategoryRename("Jeans", "Jeans", cats).ok).toBe(false);
    expect(checkCategoryRename("Jeans", "x".repeat(61), cats).ok).toBe(false);
  });
});
