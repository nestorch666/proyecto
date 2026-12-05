import { describe, expect, it } from "vitest";
import type { Variant } from "../../domain/schemas";
import {
  buildVariantMatrix,
  colorSwatch,
  compareSizes,
  totalStock,
} from "./logic";

const v = (size: string, color: string, stock: number): Variant => ({
  id: `${size}-${color}`,
  productId: "p",
  size,
  color,
  stock,
});

describe("compareSizes", () => {
  it("ordena letras y números", () => {
    expect(["XL", "S", "XS", "M"].sort(compareSizes)).toEqual([
      "XS",
      "S",
      "M",
      "XL",
    ]);
    expect(["32", "28", "30"].sort(compareSizes)).toEqual(["28", "30", "32"]);
  });
});

describe("buildVariantMatrix", () => {
  const m = buildVariantMatrix([
    v("M", "Negro", 2),
    v("S", "Negro", 0),
    v("S", "Azul", 4),
  ]);
  it("deduplica y ordena ejes", () => {
    expect(m.sizes).toEqual(["S", "M"]);
    expect(m.colors).toEqual(["Azul", "Negro"]);
  });
  it("devuelve celdas y undefined si no existe", () => {
    expect(m.cell("S", "Azul")?.stock).toBe(4);
    expect(m.cell("M", "Azul")).toBeUndefined();
  });
});

describe("totalStock / colorSwatch", () => {
  it("suma stock", () => {
    expect(totalStock([v("S", "A", 2), v("M", "A", 3)])).toBe(5);
  });
  it("resuelve colores conocidos sin importar mayúsculas", () => {
    expect(colorSwatch("Negro")).toBe("#171717");
    expect(colorSwatch("Floral")).toBeNull();
  });
});
