import { describe, expect, it } from "vitest";
import type { ProductWithVariants } from "../../data";
import {
  availableSizes,
  compareSizes,
  EMPTY_FILTERS,
  filterProducts,
  summarizeProduct,
} from "./logic";

const mk = (
  id: string,
  name: string,
  category: string,
  variants: [string, string, number][],
  active = true,
): ProductWithVariants => ({
  product: {
    id,
    name,
    category,
    price: 1000,
    active,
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
  mk("a", "Jean mom fit", "Jeans", [
    ["28", "Azul", 0],
    ["30", "Azul", 2],
    ["32", "Negro", 1],
  ]),
  mk("b", "Jean recto", "Jeans", [["28", "Azul", 3]]),
  mk("c", "Blusa lino", "Blusas", [
    ["S", "Blanco", 0],
    ["M", "Blanco", 0],
  ]),
  mk("d", "Vestido", "Vestidos", [["M", "Rojo", 4]], false),
];

const names = (r: ProductWithVariants[]) => r.map((i) => i.product.id);

describe("filterProducts", () => {
  it("busca 'jean' + talla 30 y solo muestra coincidencias con stock en 30", () => {
    const r = filterProducts(items, {
      ...EMPTY_FILTERS,
      query: "jean",
      size: "30",
    });
    expect(names(r)).toEqual(["a"]);
  });
  it("la talla 28 excluye al producto cuyo stock en 28 es 0", () => {
    const r = filterProducts(items, { ...EMPTY_FILTERS, size: "28" });
    expect(names(r)).toEqual(["b"]);
  });
  it("busca por categoría sin acentos ni mayúsculas", () => {
    expect(
      names(filterProducts(items, { ...EMPTY_FILTERS, query: "BLUSAS" })),
    ).toEqual(["c"]);
  });
  it("'solo con stock' oculta agotados; sin él los muestra", () => {
    expect(names(filterProducts(items, EMPTY_FILTERS))).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(
      names(filterProducts(items, { ...EMPTY_FILTERS, onlyInStock: true })),
    ).toEqual(["a", "b"]);
  });
  it("talla y color deben coincidir en la misma variante", () => {
    const r = filterProducts(items, {
      ...EMPTY_FILTERS,
      size: "30",
      color: "Negro",
    });
    expect(r).toEqual([]);
  });
  it("oculta productos inactivos", () => {
    expect(
      names(filterProducts(items, { ...EMPTY_FILTERS, query: "vestido" })),
    ).toEqual([]);
  });
});

describe("summarizeProduct", () => {
  it("clasifica el nivel de stock", () => {
    expect(summarizeProduct(items[2]).level).toBe("out");
    expect(summarizeProduct(items[1]).level).toBe("low");
    expect(summarizeProduct(mk("y", "y", "y", [["S", "Rojo", 9]])).level).toBe(
      "ok",
    );
    expect(summarizeProduct(mk("x", "x", "x", [["S", "Rojo", 1]])).level).toBe(
      "last",
    );
    expect(summarizeProduct(items[0]).colors).toEqual(["Azul", "Negro"]);
  });
});

describe("tallas", () => {
  it("ordena letras antes que números", () => {
    expect(["XL", "30", "S", "28", "M"].sort(compareSizes)).toEqual([
      "S",
      "M",
      "XL",
      "28",
      "30",
    ]);
  });
  it("lista solo tallas con stock", () => {
    expect(availableSizes(items)).toEqual(["28", "30", "32"]);
  });
});
