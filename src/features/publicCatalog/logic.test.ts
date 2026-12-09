import { describe, expect, it } from "vitest";
import { CATALOG_PACK_LABELS } from "../../domain/labels";
import {
  CATALOG_PACKS,
  type CatalogRequestItem,
  PublicProductSchema,
} from "../../domain/schemas";
import {
  addToSelection,
  describeQuantity,
  itemUnits,
  packUnits,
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
