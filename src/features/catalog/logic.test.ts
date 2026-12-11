import { describe, expect, it } from "vitest";
import type { ProductWithVariants } from "../../data";
import type { Variant } from "../../domain/schemas";
import {
  availableSizes,
  buildVariantMatrix,
  colorSwatch,
  compareSizes,
  EMPTY_FILTERS,
  filterProducts,
  generateVariants,
  hasActiveFilters,
  inStockColors,
  parseCatalogStatus,
  sheetFilterCount,
  summarizeProduct,
  totalStock,
  validateProductForm,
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

describe("filterProducts · estado (11.4)", () => {
  it("por defecto solo publicadas; 'Ocultas' solo las ocultas", () => {
    expect(names(filterProducts(items, EMPTY_FILTERS))).not.toContain("d");
    expect(
      names(filterProducts(items, { ...EMPTY_FILTERS, status: "hidden" })),
    ).toEqual(["d"]);
  });

  it("agotadas, stock bajo y sin foto (entre las publicadas)", () => {
    expect(
      names(filterProducts(items, { ...EMPTY_FILTERS, status: "out" })),
    ).toEqual(["c"]);
    expect(
      names(filterProducts(items, { ...EMPTY_FILTERS, status: "low" })),
    ).toEqual(["a", "b"]);
    const withPhoto = items.map((i) =>
      i.product.id === "a"
        ? { ...i, product: { ...i.product, photoUrl: "x.jpg" } }
        : i,
    );
    expect(
      names(
        filterProducts(withPhoto, { ...EMPTY_FILTERS, status: "no_photo" }),
      ),
    ).toEqual(["b", "c"]);
  });

  it("el estado cuenta como filtro activo y en el sheet", () => {
    const f = { ...EMPTY_FILTERS, status: "out" as const };
    expect(hasActiveFilters(f)).toBe(true);
    expect(sheetFilterCount(f)).toBe(1);
  });

  it("?estado= de la URL", () => {
    expect(parseCatalogStatus("hidden")).toBe("hidden");
    expect(parseCatalogStatus("otra")).toBe("");
    expect(parseCatalogStatus(null)).toBe("");
  });
});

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

const mkVariant = (size: string, color: string, stock: number): Variant => ({
  id: `${size}-${color}`,
  productId: "p",
  size,
  color,
  stock,
});

describe("buildVariantMatrix", () => {
  const m = buildVariantMatrix([
    mkVariant("M", "Negro", 2),
    mkVariant("S", "Negro", 0),
    mkVariant("S", "Azul", 4),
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
    expect(totalStock([mkVariant("S", "A", 2), mkVariant("M", "A", 3)])).toBe(
      5,
    );
  });
  it("resuelve colores conocidos sin importar mayúsculas", () => {
    expect(colorSwatch("Negro")).toBe("#171717");
    expect(colorSwatch("Floral")).toBeNull();
  });
});

describe("generateVariants", () => {
  let n = 0;
  const newId = () => `n${++n}`;
  it("3 tallas × 2 colores genera 6 variantes con stock inicial", () => {
    const r = generateVariants({
      productId: "p",
      sizes: ["S", "M", "L"],
      colors: ["Negro", "Blanco"],
      initialStock: 4,
      newId,
    });
    expect(r).toHaveLength(6);
    expect(r.every((x) => x.stock === 4 && x.productId === "p")).toBe(true);
  });
  it("conserva existentes (id y stock) y no duplica", () => {
    const existing = [mkVariant("S", "Negro", 9)];
    const r = generateVariants({
      productId: "p",
      sizes: ["S", "M"],
      colors: ["Negro"],
      initialStock: 1,
      existing,
      newId,
    });
    expect(r).toHaveLength(2);
    expect(r.find((x) => x.size === "S")).toBe(existing[0]);
    expect(r.find((x) => x.size === "M")?.stock).toBe(1);
  });
  it("descarta combinaciones deseleccionadas", () => {
    const r = generateVariants({
      productId: "p",
      sizes: ["S"],
      colors: ["Negro"],
      existing: [mkVariant("S", "Negro", 2), mkVariant("M", "Negro", 2)],
    });
    expect(r).toHaveLength(1);
  });
});

describe("validateProductForm", () => {
  const ok = {
    name: "Blusa lino",
    category: "Blusas",
    price: "12,50",
    wholesalePrice: "",
  };
  it("acepta datos válidos y convierte a centavos", () => {
    const r = validateProductForm(ok, [mkVariant("S", "Negro", 1)]);
    expect(r.ok && r.product.price).toBe(1250);
  });
  it("devuelve mensajes en español", () => {
    const r = validateProductForm({ ...ok, name: " ", price: "" }, []);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.name).toBe("Escribe el nombre");
      expect(r.errors.price).toBe("Escribe el precio");
      expect(r.errors.variants).toMatch(/talla y un color/);
    }
  });
  it("rechaza precio inválido", () => {
    const r = validateProductForm({ ...ok, wholesalePrice: "abc" }, [
      mkVariant("S", "A", 1),
    ]);
    expect(!r.ok && r.errors.wholesalePrice).toBe("Precio inválido");
  });
});

describe("10.1 · inStockColors", () => {
  const v = (size: string, color: string, stock: number): Variant => ({
    id: `${size}-${color}`,
    productId: "p",
    size,
    color,
    stock,
  });

  it("agrupa por color, ordena colores y tallas, y omite lo agotado", () => {
    const out = inStockColors([
      v("L", "Rojo", 2),
      v("M", "Azul", 1),
      v("S", "Azul", 4),
      v("XL", "Azul", 0),
      v("M", "Rojo", 1),
      v("28", "Negro", 0),
    ]);
    expect(out).toEqual([
      { color: "Azul", sizes: ["S", "M"] },
      { color: "Rojo", sizes: ["M", "L"] },
    ]);
  });

  it("sin stock en ninguna variante: lista vacía", () => {
    expect(inStockColors([v("M", "Azul", 0)])).toEqual([]);
    expect(inStockColors([])).toEqual([]);
  });

  it("tallas numéricas de menor a mayor", () => {
    expect(
      inStockColors([
        v("32", "Azul", 1),
        v("28", "Azul", 1),
        v("30", "Azul", 1),
      ]),
    ).toEqual([{ color: "Azul", sizes: ["28", "30", "32"] }]);
  });
});
