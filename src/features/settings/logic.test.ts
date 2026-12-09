import { describe, expect, it } from "vitest";
import type { ProductWithVariants } from "../../data/repositories";
import type { Customer } from "../../domain/schemas";
import { StoreSettingsSchema } from "../../domain/schemas";
import { DEFAULT_WHATSAPP_TEMPLATE } from "../../domain/settings";
import {
  CATALOG_TEMPLATE_CSV,
  CUSTOMERS_TEMPLATE_CSV,
  catalogShareMessage,
  catalogUrl,
  centsToInput,
  decodeCsvBytes,
  IMPORT_MAX_ROWS,
  insertPlaceholder,
  localeForCurrency,
  parseCsv,
  parseCsvMoney,
  planCatalogImport,
  planCustomersImport,
  previewTemplate,
  type SettingsForm,
  suggestSlug,
  validateSettingsForm,
} from "./logic";

const form: SettingsForm = {
  storeName: "  Casa Urbana ",
  currency: "USD",
  locale: "es-NI",
  defaultDeliveryFee: "60,50",
  reservationDays: 7,
  whatsappTemplate: DEFAULT_WHATSAPP_TEMPLATE,
  paymentInfo: " BAC 123 ",
  catalogEnabled: false,
  slug: "",
  whatsappPhone: "",
};

describe("7.1 · validateSettingsForm", () => {
  it("normaliza: recorta textos, delivery a centavos y locale según la moneda", () => {
    const r = validateSettingsForm(form);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toMatchObject({
        storeName: "Casa Urbana",
        currency: "USD",
        locale: "es-US",
        defaultDeliveryFee: 6050,
        paymentInfo: "BAC 123",
      });
      // el resultado cumple el esquema de dominio
      expect(StoreSettingsSchema.safeParse(r.value).success).toBe(true);
    }
  });

  it("delivery vacío = 0", () => {
    const r = validateSettingsForm({ ...form, defaultDeliveryFee: "" });
    expect(r.ok && r.value.defaultDeliveryFee).toBe(0);
  });

  it("reporta todos los errores a la vez", () => {
    const r = validateSettingsForm({
      ...form,
      storeName: "  ",
      defaultDeliveryFee: "abc",
      reservationDays: 0,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual([
        "defaultDeliveryFee",
        "reservationDays",
        "storeName",
      ]);
    }
  });

  it("rechaza más de 30 días y monedas no disponibles", () => {
    expect(validateSettingsForm({ ...form, reservationDays: 31 }).ok).toBe(
      false,
    );
    expect(validateSettingsForm({ ...form, currency: "EUR" }).ok).toBe(false);
  });
});

describe("9.4b · catálogo público en Ajustes", () => {
  const on = {
    ...form,
    catalogEnabled: true,
    slug: " Casa-Urbana ",
    whatsappPhone: "+505 8888 0000",
  };

  it("normaliza el link y el WhatsApp, y cumple el esquema", () => {
    const r = validateSettingsForm(on);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toMatchObject({
        catalogEnabled: true,
        slug: "casa-urbana",
        whatsappPhone: "+50588880000",
      });
      expect(StoreSettingsSchema.safeParse(r.value).success).toBe(true);
    }
  });

  it("apagado y sin datos: guarda sin link ni WhatsApp", () => {
    const r = validateSettingsForm(form);
    expect(r.ok && r.value.slug).toBeUndefined();
    expect(r.ok && r.value.whatsappPhone).toBeUndefined();
  });

  it("activo exige el link; WhatsApp es opcional", () => {
    const r = validateSettingsForm({ ...on, slug: "", whatsappPhone: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toEqual(["slug"]);
  });

  it("rechaza links reservados o mal formados y teléfonos inválidos", () => {
    const bad = validateSettingsForm({
      ...on,
      slug: "pedidos",
      whatsappPhone: "12",
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.slug).toBe("Ese nombre no está disponible");
      expect(bad.errors.whatsappPhone).toBeDefined();
    }
    const spaces = validateSettingsForm({ ...on, slug: "mi tienda" });
    expect(spaces.ok).toBe(false);
  });

  it("un link escrito con el catálogo apagado también se valida", () => {
    const r = validateSettingsForm({ ...form, slug: "ab" });
    expect(r.ok).toBe(false);
  });

  it("suggestSlug: desde el nombre, con sufijo si choca, vacío si no sirve", () => {
    expect(suggestSlug("Casa Urbana")).toBe("casa-urbana");
    expect(suggestSlug("Moda Ána & Co")).toBe("moda-ana-co");
    expect(suggestSlug("Pedidos")).toBe("pedidos-tienda");
    expect(suggestSlug("!!")).toBe("");
  });

  it("catalogUrl y mensaje para compartir", () => {
    expect(catalogUrl("https://x.app/", "casa")).toBe("https://x.app/c/casa");
    expect(catalogShareMessage(" Casa ", "https://x.app/c/casa")).toBe(
      "Mira el catálogo de Casa 👗 https://x.app/c/casa",
    );
    expect(catalogShareMessage("", "u")).toContain("nuestra tienda");
  });
});

describe("7.1 · helpers", () => {
  it("monedas: solo NIO y USD", () => {
    expect(localeForCurrency("NIO")).toBe("es-NI");
    expect(localeForCurrency("USD")).toBe("es-US");
    expect(localeForCurrency("EUR")).toBeUndefined();
  });

  it("centsToInput", () => {
    expect(centsToInput(6000)).toBe("60");
    expect(centsToInput(6050)).toBe("60.50");
  });

  it("insertPlaceholder inserta en el cursor y reemplaza la selección", () => {
    expect(insertPlaceholder("Hola ", "cliente", 5, 5)).toEqual({
      text: "Hola {cliente}",
      cursor: 14,
    });
    expect(insertPlaceholder("Hola XX!", "tienda", 5, 7).text).toBe(
      "Hola {tienda}!",
    );
  });

  it("la vista previa usa la moneda y los datos de pago", () => {
    const text = previewTemplate({
      ...form,
      storeName: "Casa Urbana",
      locale: "es-US",
      paymentInfo: "BAC 123",
    });
    expect(text).toContain("Hola María");
    expect(text).toContain("*$2,110.00*");
    expect(text).toContain("Datos de pago:\nBAC 123");
  });
});

describe("7.1 · compatibilidad de ajustes guardados", () => {
  it("ajustes antiguos sin paymentInfo se leen con cadena vacía", () => {
    const r = StoreSettingsSchema.parse({
      storeName: "X",
      currency: "NIO",
      locale: "es-NI",
      defaultDeliveryFee: 0,
      whatsappTemplate: "",
      reservationDays: 7,
    });
    expect(r.paymentInfo).toBe("");
  });
});

// ============================================================ 8.8 · Importación CSV

const ids = () => {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
};
const NOW = () => new Date("2026-03-01T12:00:00Z");
const opts = () => ({ newId: ids(), now: NOW });

describe("8.8 · parseCsv", () => {
  it("lee con coma, punto y coma o tabulador (se detecta)", () => {
    expect(parseCsv("a,b,c\n1,2,3")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
    expect(parseCsv("a;b;c\n1;2;3")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("quita el BOM de UTF-8 y acepta \\r\\n", () => {
    expect(parseCsv("\uFEFFnombre;tel\r\nAna;1\r\n")).toEqual([
      ["nombre", "tel"],
      ["Ana", "1"],
    ]);
  });

  it("respeta comillas: separadores, comillas dobles y saltos de línea dentro del campo", () => {
    const rows = parseCsv(
      'n;nota\n"Ana; la mayor";"dijo ""hola""\ny se fue"\nLuis;ok',
    );
    expect(rows).toEqual([
      ["n", "nota"],
      ["Ana; la mayor", 'dijo "hola"\ny se fue'],
      ["Luis", "ok"],
    ]);
  });

  it("ignora filas totalmente vacías y conserva celdas vacías", () => {
    expect(parseCsv("a;b;c\n\n;;\n1;;3\n")).toEqual([
      ["a", "b", "c"],
      ["1", "", "3"],
    ]);
  });

  it("el separador solo se detecta en la cabecera (comas en un dato no lo cambian)", () => {
    expect(parseCsv("a;b\n1,5;2")).toEqual([
      ["a", "b"],
      ["1,5", "2"],
    ]);
  });

  it("decodeCsvBytes: UTF-8 y, si no lo es, Windows-1252", () => {
    const utf8 = new TextEncoder().encode("María").buffer;
    expect(decodeCsvBytes(utf8)).toBe("María");
    expect(
      decodeCsvBytes(new Uint8Array([0x4d, 0x61, 0x72, 0xed, 0x61]).buffer),
    ).toBe("María");
  });
});

describe("8.8 · parseCsvMoney", () => {
  it.each([
    ["120", 12000],
    ["120.5", 12050],
    ["120,50", 12050],
    ["1.200", 120000],
    ["1.200,50", 120050],
    ["1,200.50", 120050],
    ["C$ 85", 8500],
    ["85 C$", 8500],
    ["1 200", 120000],
    ["$1,299", 129900],
    ["0,99", 99],
    ["1.005", 100500],
  ])("%s → %i centavos", (text, cents) => {
    expect(parseCsvMoney(text)).toBe(cents);
  });
  it.each(["", "abc", "-5", "1,2,3", "1e5", "12abc3"])(
    "«%s» es inválido",
    (text) => {
      expect(parseCsvMoney(text)).toBeNull();
    },
  );
  it("devuelve enteros (sin errores de coma flotante)", () => {
    expect(parseCsvMoney("19.99")).toBe(1999);
    expect(parseCsvMoney("0.07")).toBe(7);
  });
});

const HEADER = "producto;categoria;precio;precio_mayorista;talla;color;stock";
const csv = (...lines: string[]) => parseCsv([HEADER, ...lines].join("\n"));
const existingProduct = (
  name: string,
  variants: [string, string][],
): ProductWithVariants => ({
  product: {
    id: `p-${name}`,
    name,
    category: "Jeans",
    price: 100,
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  variants: variants.map(([size, color], i) => ({
    id: `v-${name}-${i}`,
    productId: `p-${name}`,
    size,
    color,
    stock: 1,
  })),
});

describe("8.8 · planCatalogImport", () => {
  it("agrupa variantes por producto y convierte precios a centavos", () => {
    const plan = planCatalogImport(
      csv(
        "Jean mom;Jeans;850;700;M;Azul;5",
        "jean MOM ;jeans;850;700;L;Azul;3",
        "Camiseta;Tops;350,50;;M;Negro;",
      ),
      [],
      opts(),
    );
    expect(plan.errors).toEqual([]);
    expect(plan.duplicates).toEqual([]);
    expect(
      plan.products.map((p) => [p.name, p.price, p.wholesalePrice]),
    ).toEqual([
      ["Jean mom", 85000, 70000],
      ["Camiseta", 35050, undefined],
    ]);
    expect(plan.variants.map((v) => [v.size, v.color, v.stock])).toEqual([
      ["M", "Azul", 5],
      ["L", "Azul", 3],
      ["M", "Negro", 0],
    ]);
    expect(plan.variants[0]?.productId).toBe(plan.variants[1]?.productId);
    expect(plan.variants[2]?.productId).toBe(plan.products[1]?.id);
    expect(plan.totalRows).toBe(3);
  });

  it("errores por fila con su número (la cabecera es la fila 1) y en español", () => {
    const plan = planCatalogImport(
      csv(
        ";Jeans;850;;M;Azul;1",
        "A;Jeans;abc;;M;Azul;1",
        "B;Jeans;10;;M;Azul;-2",
        "C;Jeans;10;;M;;1",
        "D;Jeans;10;;M;Azul;1",
      ),
      [],
      opts(),
    );
    expect(plan.errors.map((e) => e.row)).toEqual([2, 3, 4, 5]);
    expect(plan.errors[0]?.message).toBe("Falta el producto.");
    expect(plan.errors[1]?.message).toContain("recio inválido «abc»");
    expect(plan.errors[2]?.message).toContain("tock inválido «-2»");
    expect(plan.errors[3]?.message).toBe("Falta el color.");
    expect(plan.variants).toHaveLength(1);
  });

  it("omite repetidas dentro del archivo (gana la primera) y avisa la fila original", () => {
    const plan = planCatalogImport(
      csv(
        "Jean;Jeans;850;;M;Azul;5",
        "Jean;Jeans;850;;m;azul;9",
        "Jean;Jeans;850;;L;Azul;1",
      ),
      [],
      opts(),
    );
    expect(plan.variants.map((v) => v.stock)).toEqual([5, 1]);
    expect(plan.duplicates).toEqual([
      { row: 3, message: "Jean · m · azul: repetida (fila 2)." },
    ]);
  });

  it("omite variantes que ya están en el catálogo y agrega solo las nuevas al producto existente", () => {
    const existing = [existingProduct("Jean mom", [["M", "Azul"]])];
    const plan = planCatalogImport(
      csv(
        "jean mom;Otra;999;;M;Azul;5",
        "Jean mom;Otra;999;;L;Azul;2",
        "Jean mom;Otra;999;;L;Azul;4",
      ),
      existing,
      opts(),
    );
    expect(plan.products).toEqual([]);
    expect(plan.addedToExisting).toBe(1);
    expect(plan.variants).toHaveLength(1);
    expect(plan.variants[0]).toMatchObject({
      productId: "p-Jean mom",
      size: "L",
      stock: 2,
    });
    expect(plan.duplicates.map((d) => d.row)).toEqual([2, 4]);
    expect(plan.duplicates[0]?.message).toContain("ya está en el catálogo");
  });

  it("filas del mismo producto con otra categoría o precio son error (no se mezcla en silencio)", () => {
    const plan = planCatalogImport(
      csv(
        "Jean;Jeans;850;;M;Azul;1",
        "Jean;Jeans;900;;L;Azul;1",
        "Jean;Pantalones;850;;S;Azul;1",
      ),
      [],
      opts(),
    );
    expect(plan.variants).toHaveLength(1);
    expect(plan.errors.map((e) => e.row)).toEqual([3, 4]);
    expect(plan.errors[0]?.message).toContain("fila 2");
  });

  it("acepta cabeceras con acentos, mayúsculas y alias, y el orden de columnas libre", () => {
    const rows = parseCsv(
      "Color,Talla,Stock,Precio,Categoría,Nombre\nAzul,M,2,10,Jeans,Jean",
    );
    const plan = planCatalogImport(rows, [], opts());
    expect(plan.errors).toEqual([]);
    expect(plan.variants[0]).toMatchObject({
      size: "M",
      color: "Azul",
      stock: 2,
    });
  });

  it("error de archivo: falta una columna, vacío, sin datos o demasiadas filas", () => {
    expect(
      planCatalogImport(parseCsv("producto;precio\nA;1"), [], opts()).fileError,
    ).toContain("categoria, talla, color");
    expect(planCatalogImport([], [], opts()).fileError).toBe(
      "El archivo está vacío.",
    );
    expect(planCatalogImport(parseCsv(HEADER), [], opts()).fileError).toContain(
      "no tiene filas",
    );
    const many = Array.from(
      { length: IMPORT_MAX_ROWS + 1 },
      (_, i) => `P${i};C;1;;M;A;1`,
    );
    expect(planCatalogImport(csv(...many), [], opts()).fileError).toContain(
      "Máximo 2000",
    );
  });

  it("la plantilla descargable se importa sin errores ni repetidas", () => {
    const plan = planCatalogImport(parseCsv(CATALOG_TEMPLATE_CSV), [], opts());
    expect(plan.errors).toEqual([]);
    expect(plan.duplicates).toEqual([]);
    expect(plan.products).toHaveLength(2);
    expect(plan.variants).toHaveLength(3);
  });

  it("100 variantes (20 productos × 5 tallas) → 100 sin repetidas", () => {
    const lines = Array.from({ length: 20 }, (_, p) =>
      ["XS", "S", "M", "L", "XL"].map(
        (t) => `Producto ${p};Cat;${p + 10};;${t};Azul;3`,
      ),
    ).flat();
    const plan = planCatalogImport(csv(...lines), [], opts());
    expect(plan.variants).toHaveLength(100);
    expect(plan.products).toHaveLength(20);
    expect(plan.errors.length + plan.duplicates.length).toBe(0);
  });
});

const customer = (phone: string, name = "X"): Customer => ({
  id: `c-${phone}`,
  name,
  phone,
  tags: [],
  createdAt: "2026-01-01T00:00:00.000Z",
});

describe("8.8 · planCustomersImport", () => {
  const head = "nombre;telefono;talla_usual;etiquetas;notas";
  const rows = (...l: string[]) => parseCsv([head, ...l].join("\n"));

  it("normaliza teléfonos a E.164, etiquetas y campos opcionales", () => {
    const plan = planCustomersImport(
      rows(
        "Ana;8888 1234;M;VIP| Zona Norte |vip;Le gusta el rojo",
        "Luis;+505 7777-0000;;;",
      ),
      [],
      opts(),
    );
    expect(plan.errors).toEqual([]);
    expect(plan.customers[0]).toMatchObject({
      name: "Ana",
      phone: "+50588881234",
      usualSize: "M",
      tags: ["vip", "Zona Norte"],
      notes: "Le gusta el rojo",
    });
    expect(plan.customers[1]).toMatchObject({
      phone: "+50577770000",
      tags: [],
    });
    expect(plan.customers[1]?.usualSize).toBeUndefined();
  });

  it("errores con número de fila: falta nombre/teléfono o teléfono inválido", () => {
    const plan = planCustomersImport(
      rows(";8888 1234", "Ana;", "Luis;12"),
      [],
      opts(),
    );
    expect(plan.errors.map((e) => [e.row, e.message])).toEqual([
      [2, "Falta el nombre."],
      [3, "Falta el teléfono."],
      [4, "Teléfono inválido «12»."],
    ]);
  });

  it("omite teléfonos repetidos en el archivo (aunque se escriban distinto) y los ya registrados", () => {
    const plan = planCustomersImport(
      rows(
        "Ana;8888 1234",
        "Ana 2;+505-8888-1234",
        "Beto;8777 0000",
        "Cris;8666 0000",
      ),
      [customer("+50587770000", "Beto viejo")],
      opts(),
    );
    expect(plan.customers.map((c) => c.name)).toEqual(["Ana", "Cris"]);
    expect(plan.duplicates).toEqual([
      { row: 3, message: "Ana 2: teléfono repetido (fila 2)." },
      { row: 4, message: "Beto: el teléfono +50587770000 ya está registrado." },
    ]);
  });

  it("error de archivo si falta la columna de teléfono", () => {
    expect(
      planCustomersImport(parseCsv("nombre\nAna"), [], opts()).fileError,
    ).toContain("telefono");
  });

  it("la plantilla descargable se importa sin errores", () => {
    const plan = planCustomersImport(
      parseCsv(CUSTOMERS_TEMPLATE_CSV),
      [],
      opts(),
    );
    expect(plan.errors).toEqual([]);
    expect(plan.customers).toHaveLength(2);
  });

  it("200 clientes con un 10 % repetido → 180 únicos", () => {
    const lines = Array.from(
      { length: 200 },
      (_, i) => `Cliente ${i};${88000000 + (i % 180)}`,
    );
    const plan = planCustomersImport(rows(...lines), [], opts());
    expect(plan.customers).toHaveLength(180);
    expect(plan.duplicates).toHaveLength(20);
  });
});
