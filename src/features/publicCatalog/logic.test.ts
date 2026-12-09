import { describe, expect, it } from "vitest";
import { CATALOG_PACK_LABELS } from "../../domain/labels";
import type { PublicProduct, PublicVariant } from "../../domain/schemas";
import {
  CATALOG_PACKS,
  type CatalogRequestItem,
  PublicProductSchema,
} from "../../domain/schemas";
import {
  addToSelection,
  describeQuantity,
  describeUnits,
  EMPTY_PUBLIC_FILTERS,
  filterPublicProducts,
  firstAvailableColor,
  groupByColor,
  indexCatalog,
  isProductAvailable,
  itemUnits,
  onlyAvailableSize,
  packChipLabel,
  packUnits,
  parseStoredSelection,
  publicSizes,
  RESERVED_SLUGS,
  SLUG_MAX,
  setLineCount,
  slugify,
  totalUnits,
  validateCatalogRequest,
  validateSlug,
} from "./logic";

const line = (
  variantId: string,
  pack: CatalogRequestItem["pack"],
  packCount: number,
): CatalogRequestItem => ({ variantId, pack, packCount });

describe("presentaciones", () => {
  it("unidad 1, tercio 3, media docena 6, docena 12", () => {
    expect(packUnits("unit")).toBe(1);
    expect(packUnits("third")).toBe(3);
    expect(packUnits("half_dozen")).toBe(6);
    expect(packUnits("dozen")).toBe(12);
  });

  it("todas las presentaciones tienen etiqueta", () => {
    for (const p of CATALOG_PACKS) {
      expect(CATALOG_PACK_LABELS[p].units).toBeGreaterThan(0);
    }
  });

  it("unidades = cuántas × unidades de la presentación", () => {
    expect(itemUnits(line("a", "dozen", 2))).toBe(24);
    expect(itemUnits(line("a", "third", 3))).toBe(9);
    expect(itemUnits(line("a", "unit", 5))).toBe(5);
  });

  it("totalUnits suma todas las líneas", () => {
    expect(totalUnits([line("a", "dozen", 1), line("b", "unit", 2)])).toBe(14);
    expect(totalUnits([])).toBe(0);
  });
});

describe("describeQuantity", () => {
  it("singular y plural", () => {
    expect(describeQuantity(line("a", "unit", 1))).toBe("1 unidad");
    expect(describeQuantity(line("a", "unit", 3))).toBe("3 unidades");
    expect(describeQuantity(line("a", "third", 1))).toBe("1 tercio (3 u.)");
    expect(describeQuantity(line("a", "half_dozen", 2))).toBe(
      "2 medias docenas (12 u.)",
    );
    expect(describeQuantity(line("a", "dozen", 1))).toBe("1 docena (12 u.)");
    expect(describeQuantity(line("a", "dozen", 2))).toBe("2 docenas (24 u.)");
  });
});

describe("addToSelection", () => {
  it("agrega una línea nueva", () => {
    const r = addToSelection([], line("a", "unit", 1));
    expect(r.ok).toBe(true);
    expect(r.items).toEqual([line("a", "unit", 1)]);
  });

  it("misma talla/color y presentación suma la cantidad", () => {
    const r = addToSelection([line("a", "dozen", 1)], line("a", "dozen", 2));
    expect(r.items).toEqual([line("a", "dozen", 3)]);
  });

  it("misma variante con otra presentación es otra línea", () => {
    const r = addToSelection([line("a", "dozen", 1)], line("a", "unit", 1));
    expect(r.items).toHaveLength(2);
  });

  it("no pasa de 20 por línea", () => {
    const r = addToSelection([line("a", "unit", 19)], line("a", "unit", 2));
    expect(r.ok).toBe(false);
    expect(r.items).toEqual([line("a", "unit", 19)]);
  });

  it("no pasa de 10 líneas", () => {
    const full = Array.from({ length: 10 }, (_, i) => line(`v${i}`, "unit", 1));
    const r = addToSelection(full, line("nueva", "unit", 1));
    expect(r.ok).toBe(false);
    expect(r.items).toHaveLength(10);
    // pero sumar a una existente sí se puede
    expect(addToSelection(full, line("v0", "unit", 1)).ok).toBe(true);
  });

  it("no pasa de 240 unidades en total", () => {
    // 19 docenas = 228; otra docena = 240 (cabe); dos más = 252 (no cabe)
    const base = [line("a", "dozen", 19)];
    expect(addToSelection(base, line("b", "dozen", 1)).ok).toBe(true);
    const r = addToSelection(base, line("b", "dozen", 2));
    expect(r.ok).toBe(false);
    expect(r.items).toEqual(base);
  });

  it("rechaza cantidades inválidas y no muta la selección original", () => {
    const base = [line("a", "unit", 1)];
    expect(addToSelection(base, line("a", "unit", 0)).ok).toBe(false);
    expect(addToSelection(base, line("a", "unit", 1.5)).ok).toBe(false);
    addToSelection(base, line("a", "unit", 1));
    expect(base).toEqual([line("a", "unit", 1)]);
  });
});

describe("setLineCount", () => {
  it("cambia la cantidad de una línea", () => {
    expect(setLineCount([line("a", "unit", 1)], 0, 4)).toEqual([
      line("a", "unit", 4),
    ]);
  });

  it("menos de 1 quita la línea", () => {
    expect(setLineCount([line("a", "unit", 1)], 0, 0)).toEqual([]);
  });

  it("se acota a 20 y a las 240 unidades totales", () => {
    expect(setLineCount([line("a", "unit", 1)], 0, 99)).toEqual([
      line("a", "unit", 20),
    ]);
    const items = [line("a", "dozen", 19), line("b", "dozen", 1)];
    // la línea b solo puede crecer hasta completar 240 u. (ya está en el tope)
    expect(setLineCount(items, 1, 5)).toEqual([
      line("a", "dozen", 19),
      line("b", "dozen", 1),
    ]);
  });

  it("un índice que no existe no cambia nada", () => {
    expect(setLineCount([line("a", "unit", 1)], 3, 2)).toEqual([
      line("a", "unit", 1),
    ]);
  });
});

describe("validateCatalogRequest", () => {
  const ok = {
    name: "  Ana Pérez ",
    phone: "8812-3456",
    items: [line("a", "dozen", 2)],
  };

  it("normaliza el teléfono a E.164 y recorta el nombre", () => {
    const r = validateCatalogRequest(ok);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.phone).toBe("+50588123456");
      expect(r.data.name).toBe("Ana Pérez");
    }
  });

  it("acepta el mismo número escrito con código de país", () => {
    const a = validateCatalogRequest({ ...ok, phone: "+505 8812 3456" });
    const b = validateCatalogRequest(ok);
    expect(a.ok && b.ok && a.data.phone === b.data.phone).toBe(true);
  });

  it("nombre muy corto o muy largo", () => {
    const short = validateCatalogRequest({ ...ok, name: "A" });
    expect(!short.ok && short.errors.name).toBe("Escribe tu nombre");
    const long = validateCatalogRequest({ ...ok, name: "x".repeat(61) });
    expect(!long.ok && long.errors.name).toBe("Máximo 60 letras");
  });

  it("teléfono inválido", () => {
    const r = validateCatalogRequest({ ...ok, phone: "abc" });
    expect(!r.ok && r.errors.phone).toBe("Revisa tu número de teléfono");
  });

  it("sin prendas o con más de 10 líneas", () => {
    const none = validateCatalogRequest({ ...ok, items: [] });
    expect(!none.ok && none.errors.items).toBe("Elige al menos una prenda");
    const many = validateCatalogRequest({
      ...ok,
      items: Array.from({ length: 11 }, (_, i) => line(`v${i}`, "unit", 1)),
    });
    expect(!many.ok && many.errors.items).toBe("Máximo 10 prendas");
  });

  it("cantidad por línea fuera de rango", () => {
    const r = validateCatalogRequest({ ...ok, items: [line("a", "unit", 21)] });
    expect(r.ok).toBe(false);
    const z = validateCatalogRequest({ ...ok, items: [line("a", "unit", 0)] });
    expect(z.ok).toBe(false);
  });

  it("más de 240 unidades en total", () => {
    const r = validateCatalogRequest({
      ...ok,
      items: [line("a", "dozen", 20), line("b", "dozen", 1)],
    });
    expect(!r.ok && r.errors.items).toBe("Máximo 240 prendas por solicitud");
  });

  it("exactamente 240 unidades es válido", () => {
    expect(
      validateCatalogRequest({ ...ok, items: [line("a", "dozen", 20)] }).ok,
    ).toBe(true);
  });

  it("campo trampa lleno = bot, sin mensajes de error", () => {
    const r = validateCatalogRequest({ ...ok, website: "http://spam" });
    expect(r).toEqual({ ok: false, bot: true, errors: {} });
  });

  it("junta varios errores", () => {
    const r = validateCatalogRequest({ name: "", phone: "", items: [] });
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual([
      "items",
      "name",
      "phone",
    ]);
  });
});

describe("slug de la tienda", () => {
  it("slugify quita acentos, símbolos y espacios", () => {
    expect(slugify("Moda Ána & Co")).toBe("moda-ana-co");
    expect(slugify("  --Boutique   Niño's--  ")).toBe("boutique-nino-s");
    expect(slugify("ÑANDÚ")).toBe("nandu");
  });

  it("slugify corta a 40 sin dejar guion al final", () => {
    const s = slugify(`${"a".repeat(39)} bbbb`);
    expect(s.length).toBeLessThanOrEqual(SLUG_MAX);
    expect(s.endsWith("-")).toBe(false);
  });

  it("válidos", () => {
    expect(validateSlug("moda-ana")).toBeNull();
    expect(validateSlug("abc")).toBeNull();
    expect(validateSlug("a".repeat(40))).toBeNull();
  });

  it("inválidos", () => {
    expect(validateSlug("ab")).toBe("Mínimo 3 caracteres");
    expect(validateSlug("a".repeat(41))).toBe("Máximo 40 caracteres");
    expect(validateSlug("Moda")).toMatch(/minúsculas/);
    expect(validateSlug("moda ana")).toMatch(/minúsculas/);
    expect(validateSlug("-moda")).toMatch(/minúsculas/);
    expect(validateSlug("moda--ana")).toMatch(/minúsculas/);
  });

  it("palabras reservadas", () => {
    for (const w of RESERVED_SLUGS.filter((w) => w.length >= 3)) {
      expect(validateSlug(w), w).toBe("Ese nombre no está disponible");
    }
  });
});

describe("PublicProduct", () => {
  it("no acepta ni conserva stock ni precio mayorista", () => {
    const parsed = PublicProductSchema.parse({
      id: "p",
      name: "Jean",
      category: "Jeans",
      price: 10000,
      wholesalePrice: 7000,
      variants: [
        { id: "v", size: "30", color: "Azul", available: true, stock: 9 },
      ],
    });
    expect(parsed).not.toHaveProperty("wholesalePrice");
    expect(parsed.variants[0]).not.toHaveProperty("stock");
  });
});

// ------------------------------------------------------------------ 9.3

const pv = (
  id: string,
  size: string,
  color: string,
  available = true,
): PublicVariant => ({ id, size, color, available });
const pp = (
  id: string,
  name: string,
  category: string,
  variants: PublicVariant[],
): PublicProduct => ({ id, name, category, price: 10000, variants });

const jean = pp("p1", "Jean Mom", "Jeans", [
  pv("a", "30", "Azul"),
  pv("b", "28", "Azul"),
  pv("c", "32", "Negro", false),
]);
const blusa = pp("p2", "Blusa Lino", "Blusas", [
  pv("d", "M", "Blanco"),
  pv("e", "S", "Blanco"),
  pv("f", "L", "Blanco", false),
]);
const agotada = pp("p3", "Vestido Ñandú", "Vestidos", [
  pv("g", "M", "Rojo", false),
]);

describe("textos de cantidad", () => {
  it("describeUnits", () => {
    expect(describeUnits(1)).toBe("1 prenda");
    expect(describeUnits(24)).toBe("24 prendas");
  });

  it("packChipLabel", () => {
    expect(packChipLabel("unit")).toBe("Unidad");
    expect(packChipLabel("third")).toBe("Tercio · 3");
    expect(packChipLabel("half_dozen")).toBe("Media docena · 6");
    expect(packChipLabel("dozen")).toBe("Docena · 12");
  });
});

describe("filtros del catálogo público", () => {
  const all = [jean, blusa, agotada];

  it("isProductAvailable", () => {
    expect(isProductAvailable(jean)).toBe(true);
    expect(isProductAvailable(agotada)).toBe(false);
  });

  it("publicSizes: solo disponibles, en orden natural y sin repetir", () => {
    expect(publicSizes(all)).toEqual(["S", "M", "28", "30"]);
    expect(publicSizes([agotada])).toEqual([]);
  });

  it("sin filtros devuelve todo", () => {
    expect(filterPublicProducts(all, EMPTY_PUBLIC_FILTERS)).toHaveLength(3);
  });

  it("busca por nombre o categoría, sin acentos ni mayúsculas", () => {
    const ids = (q: string) =>
      filterPublicProducts(all, { query: q, size: "" }).map((p) => p.id);
    expect(ids("jean")).toEqual(["p1"]);
    expect(ids("BLUSAS")).toEqual(["p2"]);
    expect(ids("nandu")).toEqual(["p3"]);
    expect(ids("zzz")).toEqual([]);
  });

  it("talla: solo coincide si esa talla está disponible", () => {
    const ids = (size: string) =>
      filterPublicProducts(all, { query: "", size }).map((p) => p.id);
    expect(ids("30")).toEqual(["p1"]);
    expect(ids("32")).toEqual([]); // existe pero agotada
    expect(ids("M")).toEqual(["p2"]); // el vestido M está agotado
  });

  it("búsqueda y talla se combinan", () => {
    expect(
      filterPublicProducts(all, { query: "jean", size: "30" }),
    ).toHaveLength(1);
    expect(filterPublicProducts(all, { query: "jean", size: "M" })).toEqual([]);
  });
});

describe("variantes por color", () => {
  it("agrupa por color, ordena las tallas y marca disponibilidad", () => {
    const groups = groupByColor(jean.variants);
    expect(groups.map((g) => g.color)).toEqual(["Azul", "Negro"]);
    expect(groups[0]?.variants.map((v) => v.size)).toEqual(["28", "30"]);
    expect(groups.map((g) => g.available)).toEqual([true, false]);
  });

  it("firstAvailableColor salta los colores agotados", () => {
    const groups = groupByColor([
      pv("x", "M", "Rojo", false),
      pv("y", "M", "Verde"),
    ]);
    expect(firstAvailableColor(groups)).toBe("Verde");
    expect(
      firstAvailableColor(groupByColor([pv("z", "M", "Rojo", false)])),
    ).toBe(undefined);
  });

  it("onlyAvailableSize: solo si hay exactamente una disponible", () => {
    const one = groupByColor([
      pv("a", "U", "Negro"),
      pv("b", "S", "Negro", false),
    ]);
    expect(onlyAvailableSize(one[0])).toBe("U");
    const two = groupByColor([pv("a", "S", "Negro"), pv("b", "M", "Negro")]);
    expect(onlyAvailableSize(two[0])).toBe("");
    expect(onlyAvailableSize(undefined)).toBe("");
  });

  it("indexCatalog busca una variante y su prenda", () => {
    const index = indexCatalog([jean, blusa]);
    expect(index.get("d")?.product.name).toBe("Blusa Lino");
    expect(index.get("c")?.variant.available).toBe(false);
    expect(index.get("nope")).toBeUndefined();
  });
});

describe("selección guardada (parseStoredSelection)", () => {
  it("vacío, dañado o de otro tipo → []", () => {
    expect(parseStoredSelection(null)).toEqual([]);
    expect(parseStoredSelection("")).toEqual([]);
    expect(parseStoredSelection("{no es json")).toEqual([]);
    expect(parseStoredSelection('{"a":1}')).toEqual([]);
  });

  it("ida y vuelta", () => {
    const items = [line("a", "dozen", 2), line("b", "unit", 3)];
    expect(parseStoredSelection(JSON.stringify(items))).toEqual(items);
  });

  it("descarta entradas inválidas y conserva las buenas", () => {
    const raw = JSON.stringify([
      line("a", "dozen", 2),
      { variantId: "b", pack: "caja", packCount: 1 },
      { variantId: "c", pack: "unit", packCount: 0 },
      "basura",
    ]);
    expect(parseStoredSelection(raw)).toEqual([line("a", "dozen", 2)]);
  });

  it("junta repetidas y respeta los límites", () => {
    const merged = parseStoredSelection(
      JSON.stringify([line("a", "unit", 2), line("a", "unit", 3)]),
    );
    expect(merged).toEqual([line("a", "unit", 5)]);
    const many = Array.from({ length: 14 }, (_, i) => line(`v${i}`, "unit", 1));
    expect(parseStoredSelection(JSON.stringify(many))).toHaveLength(10);
    const heavy = [line("a", "dozen", 20), line("b", "dozen", 5)];
    expect(
      totalUnits(parseStoredSelection(JSON.stringify(heavy))),
    ).toBeLessThanOrEqual(240);
  });
});
