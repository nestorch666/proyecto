import { describe, expect, it } from "vitest";
import type { CatalogRequest } from "../../domain/schemas";
import {
  DuplicatePhoneError,
  InvalidPaymentError,
  InvalidPhoneError,
  NotFoundError,
  OrderTransitionError,
  RateLimitError,
} from "../repositories";
import {
  createMemoryRepos,
  type MemoryRepos,
  STORAGE_KEY,
  type StorageLike,
} from "./memoryRepos";
import { createSeed } from "./seed";

const NOW = new Date("2026-12-04T15:00:00.000Z");

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

function make(storage: StorageLike | null = null): MemoryRepos {
  let n = 0;
  return createMemoryRepos({
    storage,
    latencyMs: 0,
    now: () => NOW,
    idFactory: () => `new_${++n}`,
  });
}

const stockOf = async (repos: MemoryRepos, variantId: string) => {
  for (const { variants } of await repos.products.list()) {
    const v = variants.find((x) => x.id === variantId);
    if (v) return v.stock;
  }
  throw new Error("variante no encontrada");
};

describe("lecturas", () => {
  it("carga el seed", async () => {
    const repos = make();
    expect(await repos.metrics.counts()).toEqual({
      products: 9,
      customers: 12,
      orders: 21,
    });
    expect((await repos.settings.get()).currency).toBe("NIO");
  });

  it("devuelve copias: mutar el resultado no altera el estado", async () => {
    const repos = make();
    const [first] = await repos.customers.list();
    first.name = "Alterado";
    expect((await repos.customers.get(first.id)).name).not.toBe("Alterado");
  });

  it("get inexistente lanza NotFoundError", async () => {
    await expect(make().orders.get("nope")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe("clientes", () => {
  const input = {
    name: "Nueva Cliente",
    phone: "8811 2233",
    tags: ["minorista"],
  };

  it("crea un cliente normalizando el teléfono a +505", async () => {
    const repos = make();
    const c = await repos.customers.save(input);
    expect(c.phone).toBe("+50588112233");
    expect(c.createdAt).toBe(NOW.toISOString());
    expect((await repos.metrics.counts()).customers).toBe(13);
    expect(await repos.customers.findByPhone("88112233")).toMatchObject({
      id: c.id,
    });
  });

  it("rechaza teléfono duplicado con el cliente existente", async () => {
    const repos = make();
    await repos.customers.save(input);
    const err = await repos.customers
      .save({ ...input, name: "Otra" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(DuplicatePhoneError);
    expect((err as DuplicatePhoneError).existing.name).toBe("Nueva Cliente");
  });

  it("editar a sí mismo con su mismo teléfono es válido", async () => {
    const repos = make();
    const c = await repos.customers.save(input);
    const edited = await repos.customers.save({ ...c, name: "Editada" });
    expect(edited.name).toBe("Editada");
    expect((await repos.metrics.counts()).customers).toBe(13);
  });

  it("rechaza teléfono inválido", async () => {
    await expect(
      make().customers.save({ ...input, phone: "abc" }),
    ).rejects.toBeInstanceOf(InvalidPhoneError);
  });
});

describe("pedidos y stock", () => {
  async function createFor(repos: MemoryRepos, variantId: string, qty: number) {
    return repos.orders.create({
      channel: "whatsapp",
      items: [{ variantId, qty }],
      deliveryFee: 6_000,
    });
  }

  it("crea un pedido cotizado con snapshot, total y número correlativo", async () => {
    const repos = make();
    const o = await createFor(repos, "var_camiseta_S_blanco", 1);
    expect(o.status).toBe("quoted");
    expect(o.number).toBe("#0022");
    expect(o.items[0].snapshot.unitPrice).toBe(35_000);
    expect(o.total).toBe(41_000);
  });

  it("aplica precio mayorista con 3 prendas", async () => {
    const repos = make();
    const o = await createFor(repos, "var_camiseta_S_blanco", 3);
    expect(o.items[0].snapshot.unitPrice).toBe(26_000);
  });

  it("apartar descuenta stock, fija vencimiento; cancelar lo devuelve", async () => {
    const repos = make();
    const id = "var_camiseta_S_blanco";
    const before = await stockOf(repos, id);
    const o = await createFor(repos, id, 2);

    const reserved = await repos.orders.transition(o.id, "reserved");
    expect(reserved.status).toBe("reserved");
    expect(reserved.dueDate).toBe(
      new Date(NOW.getTime() + 7 * 86_400_000).toISOString(),
    );
    expect(await stockOf(repos, id)).toBe(before - 2);

    await repos.orders.transition(o.id, "cancelled");
    expect(await stockOf(repos, id)).toBe(before);
  });

  it("entregar desde apartado no vuelve a descontar", async () => {
    const repos = make();
    const id = "var_camiseta_S_blanco";
    const before = await stockOf(repos, id);
    const o = await createFor(repos, id, 1);
    await repos.orders.transition(o.id, "reserved");
    await repos.orders.transition(o.id, "delivered");
    expect(await stockOf(repos, id)).toBe(before - 1);
  });

  it("apartar sin stock devuelve error tipado y no cambia nada", async () => {
    const repos = make();
    const id = "var_jean_30_negro"; // stock 0 en el seed
    const o = await createFor(repos, id, 1);
    const err = await repos.orders.transition(o.id, "reserved").catch((e) => e);
    expect(err).toBeInstanceOf(OrderTransitionError);
    expect((err as OrderTransitionError).detail).toMatchObject({
      code: "insufficient_stock",
      shortages: [{ variantId: id, requested: 1, available: 0 }],
    });
    expect((await repos.orders.get(o.id)).status).toBe("quoted");
    expect(await stockOf(repos, id)).toBe(0);
  });

  describe("crear directamente apartado o entregado (4.4)", () => {
    const id = "var_camiseta_S_blanco";

    it("apartado: descuenta stock, número correlativo, abono inicial y fecha límite", async () => {
      const repos = make();
      const before = await stockOf(repos, id);
      const dueDate = "2026-12-10T23:59:59.000Z";
      const o = await repos.orders.create({
        channel: "whatsapp",
        items: [{ variantId: id, qty: 2 }],
        status: "reserved",
        dueDate,
        initialPayment: { amount: 10_000, method: "transferencia" },
      });
      expect(o.status).toBe("reserved");
      expect(o.number).toBe("#0022");
      expect(o.dueDate).toBe(dueDate);
      expect(o.paidAmount).toBe(10_000);
      expect(await stockOf(repos, id)).toBe(before - 2);
      const payments = await repos.orders.listPayments(o.id);
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({
        amount: 10_000,
        method: "transferencia",
      });
      expect((await repos.orders.list("reserved"))[0].id).toBe(o.id);
    });

    it("apartado sin fecha usa los días de apartado de la tienda", async () => {
      const repos = make();
      const o = await repos.orders.create({
        channel: "whatsapp",
        items: [{ variantId: id, qty: 1 }],
        status: "reserved",
      });
      expect(o.dueDate).toBe(
        new Date(NOW.getTime() + 7 * 86_400_000).toISOString(),
      );
    });

    it("entregado: descuenta stock y registra el pago completo", async () => {
      const repos = make();
      const before = await stockOf(repos, id);
      const o = await repos.orders.create({
        channel: "tienda",
        items: [{ variantId: id, qty: 1 }],
        status: "delivered",
        initialPayment: { amount: 35_000, method: "efectivo" },
      });
      expect(o.status).toBe("delivered");
      expect(o.dueDate).toBeUndefined();
      expect(o.paidAmount).toBe(o.total);
      expect(await stockOf(repos, id)).toBe(before - 1);
    });

    it("sin stock suficiente falla sin crear pedido ni mover stock", async () => {
      const repos = make();
      const jean = "var_jean_30_negro"; // stock 0
      const ordersBefore = (await repos.orders.list()).length;
      const err = await repos.orders
        .create({
          channel: "whatsapp",
          items: [{ variantId: jean, qty: 1 }],
          status: "reserved",
          initialPayment: { amount: 1_000, method: "efectivo" },
        })
        .catch((e) => e);
      expect(err).toBeInstanceOf(OrderTransitionError);
      expect((err as OrderTransitionError).detail.code).toBe(
        "insufficient_stock",
      );
      expect((await repos.orders.list()).length).toBe(ordersBefore);
      expect(await stockOf(repos, jean)).toBe(0);
    });

    it("un abono mayor al total falla sin crear pedido", async () => {
      const repos = make();
      const before = await stockOf(repos, id);
      const err = await repos.orders
        .create({
          channel: "whatsapp",
          items: [{ variantId: id, qty: 1 }],
          status: "reserved",
          initialPayment: { amount: 999_999, method: "efectivo" },
        })
        .catch((e) => e);
      expect(err).toBeInstanceOf(InvalidPaymentError);
      expect(await stockOf(repos, id)).toBe(before);
      expect((await repos.orders.list()).length).toBe(21);
    });
  });

  describe("consultas (inquiry) y update (5.4)", () => {
    const id = "var_camiseta_S_blanco";
    const soldOut = "var_jean_30_negro"; // stock 0 en el seed

    it("una consulta de una talla agotada se registra sin mover stock", async () => {
      const repos = make();
      const o = await repos.orders.create({
        channel: "whatsapp",
        items: [{ variantId: soldOut, qty: 1 }],
        status: "inquiry",
      });
      expect(o.status).toBe("inquiry");
      expect(o.number).toBe("#0022");
      expect(o.customerId).toBeUndefined();
      expect(await stockOf(repos, soldOut)).toBe(0);
      expect((await repos.orders.list("inquiry"))[0].id).toBe(o.id);
    });

    it("update conserva id, número y fecha; reemplaza prendas, cliente y total", async () => {
      const repos = make();
      const inquiry = await repos.orders.create({
        channel: "whatsapp",
        items: [{ variantId: soldOut, qty: 1 }],
        status: "inquiry",
      });
      const customer = (await repos.customers.list())[0];
      const total = (await repos.orders.list()).length;

      const quoted = await repos.orders.update(inquiry.id, {
        customerId: customer.id,
        channel: "instagram",
        items: [{ variantId: id, qty: 2 }],
        deliveryFee: 6_000,
        status: "quoted",
      });
      expect(quoted.id).toBe(inquiry.id);
      expect(quoted.number).toBe(inquiry.number);
      expect(quoted.createdAt).toBe(inquiry.createdAt);
      expect(quoted.status).toBe("quoted");
      expect(quoted.customerId).toBe(customer.id);
      expect(quoted.channel).toBe("instagram");
      expect(quoted.items).toHaveLength(1);
      expect(quoted.items[0].variantId).toBe(id);
      expect(quoted.total).toBe(quoted.items[0].snapshot.unitPrice * 2 + 6_000);
      // no se duplicó: mismo número de pedidos y sigue una sola vez en la lista
      expect((await repos.orders.list()).length).toBe(total);
      expect((await repos.orders.get(inquiry.id)).items[0].variantId).toBe(id);
      expect(
        (await repos.orders.list("inquiry")).some((o) => o.id === inquiry.id),
      ).toBe(false);
    });

    it("update a apartado descuenta stock, guarda abono y fecha límite", async () => {
      const repos = make();
      const before = await stockOf(repos, id);
      const inquiry = await repos.orders.create({
        channel: "whatsapp",
        items: [{ variantId: id, qty: 1 }],
        status: "inquiry",
      });
      const dueDate = "2026-12-10T23:59:59.000Z";
      const reserved = await repos.orders.update(inquiry.id, {
        channel: "whatsapp",
        items: [{ variantId: id, qty: 2 }],
        status: "reserved",
        dueDate,
        initialPayment: { amount: 10_000, method: "efectivo" },
      });
      expect(reserved.number).toBe(inquiry.number);
      expect(reserved.status).toBe("reserved");
      expect(reserved.dueDate).toBe(dueDate);
      expect(reserved.paidAmount).toBe(10_000);
      expect(await stockOf(repos, id)).toBe(before - 2);
      expect(await repos.orders.listPayments(inquiry.id)).toHaveLength(1);
    });

    it("update sin stock falla atómico: la consulta queda intacta", async () => {
      const repos = make();
      const inquiry = await repos.orders.create({
        channel: "whatsapp",
        items: [{ variantId: soldOut, qty: 1 }],
        status: "inquiry",
      });
      const err = await repos.orders
        .update(inquiry.id, {
          channel: "whatsapp",
          items: [{ variantId: soldOut, qty: 1 }],
          status: "reserved",
        })
        .catch((e) => e);
      expect(err).toBeInstanceOf(OrderTransitionError);
      expect((err as OrderTransitionError).detail.code).toBe(
        "insufficient_stock",
      );
      const after = await repos.orders.get(inquiry.id);
      expect(after.status).toBe("inquiry");
      expect(after.updatedAt).toBe(inquiry.updatedAt);
    });

    it("update solo aplica a consultas y cotizaciones", async () => {
      const repos = make();
      for (const status of ["reserved", "delivered", "cancelled"] as const) {
        const order = (await repos.orders.list(status))[0];
        const err = await repos.orders
          .update(order.id, {
            channel: "whatsapp",
            items: [{ variantId: id, qty: 1 }],
            status: "quoted",
          })
          .catch((e) => e);
        expect(err).toBeInstanceOf(OrderTransitionError);
        expect((err as OrderTransitionError).detail.code).toBe(
          "invalid_transition",
        );
      }
      const err = await repos.orders
        .update("no-existe", {
          channel: "whatsapp",
          items: [{ variantId: id, qty: 1 }],
        })
        .catch((e) => e);
      expect(err).toBeInstanceOf(NotFoundError);
    });
  });

  it("transición inválida lanza error tipado", async () => {
    const repos = make();
    const delivered = (await repos.orders.list("delivered"))[0];
    const err = await repos.orders
      .transition(delivered.id, "reserved")
      .catch((e) => e);
    expect((err as OrderTransitionError).detail.code).toBe(
      "invalid_transition",
    );
  });

  it("list filtra por estado, más recientes primero", async () => {
    const repos = make();
    const reserved = await repos.orders.list("reserved");
    expect(reserved).toHaveLength(6);
    const dates = reserved.map((o) => o.createdAt);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("abonos: suman al pedido y no pueden superar el saldo", async () => {
    const repos = make();
    const [order] = await repos.orders.list("reserved");
    const balance = order.total - order.paidAmount;
    const updated = await repos.orders.addPayment(order.id, {
      amount: 1_000,
      method: "efectivo",
    });
    expect(updated.paidAmount).toBe(order.paidAmount + 1_000);
    expect((await repos.orders.listPayments(order.id)).at(-1)?.amount).toBe(
      1_000,
    );
    await expect(
      repos.orders.addPayment(order.id, {
        amount: balance,
        method: "efectivo",
      }),
    ).rejects.toBeInstanceOf(InvalidPaymentError);
  });
});

describe("productos", () => {
  it("updateStock cambia el stock y rechaza negativos", async () => {
    const repos = make();
    const v = await repos.products.updateStock("var_jean_30_negro", 5);
    expect(v.stock).toBe(5);
    await expect(
      repos.products.updateStock("var_jean_30_negro", -1),
    ).rejects.toThrow();
  });
});

describe("persistencia y reset", () => {
  it("el estado sobrevive a una 'recarga' (nueva instancia, mismo storage)", async () => {
    const storage = fakeStorage();
    const a = make(storage);
    await a.customers.save({ name: "Persistida", phone: "88110000", tags: [] });
    await a.products.updateStock("var_jean_30_negro", 9);

    const b = make(storage);
    expect((await b.metrics.counts()).customers).toBe(13);
    expect(await stockOf(b, "var_jean_30_negro")).toBe(9);
  });

  it("reset restaura el seed y lo persiste", async () => {
    const storage = fakeStorage();
    const a = make(storage);
    await a.customers.save({ name: "Temporal", phone: "88110000", tags: [] });
    await a.reset();
    expect((await a.metrics.counts()).customers).toBe(12);
    expect((await make(storage).metrics.counts()).customers).toBe(12);
  });

  it("datos corruptos en storage: parte del seed", async () => {
    const storage = fakeStorage();
    storage.setItem(STORAGE_KEY, "{no es json");
    expect((await make(storage).metrics.counts()).orders).toBe(21);
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, data: {} }));
    expect((await make(storage).metrics.counts()).orders).toBe(21);
  });

  it("sin storage (null) funciona solo en memoria", async () => {
    const repos = make(null);
    await repos.customers.save({ name: "X", phone: "88110000", tags: [] });
    expect((await repos.metrics.counts()).customers).toBe(13);
    expect(createSeed(NOW).customers).toHaveLength(12);
  });
});

describe("8.8 · importación masiva", () => {
  const product = (id: string) => ({
    id,
    name: `Prod ${id}`,
    category: "Cat",
    price: 1000,
    active: true,
    createdAt: NOW.toISOString(),
  });
  const variant = (id: string, productId: string, size = "M") => ({
    id,
    productId,
    size,
    color: "Azul",
    stock: 2,
  });

  it("importCatalog crea productos y variantes y repetirlo no duplica", async () => {
    const repos = make();
    const before = (await repos.products.list()).length;
    const plan = {
      products: [product("imp_p1")],
      variants: [variant("imp_v1", "imp_p1"), variant("imp_v2", "imp_p1", "L")],
    };
    expect(await repos.products.importCatalog(plan)).toEqual({
      products: 1,
      variants: 2,
    });
    expect(await repos.products.importCatalog(plan)).toEqual({
      products: 0,
      variants: 0,
    });
    const after = await repos.products.list();
    expect(after).toHaveLength(before + 1);
    expect(after.find((p) => p.product.id === "imp_p1")?.variants).toHaveLength(
      2,
    );
  });

  it("es atómico: una fila inválida o una variante huérfana no deja nada a medias", async () => {
    const repos = make();
    const before = await repos.products.list();
    await expect(
      repos.products.importCatalog({
        products: [product("a1")],
        variants: [
          variant("va1", "a1"),
          { ...variant("va2", "a1", "L"), stock: -1 },
        ],
      }),
    ).rejects.toThrow();
    await expect(
      repos.products.importCatalog({
        products: [product("a2")],
        variants: [variant("vb1", "no-existe")],
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await repos.products.list()).toEqual(before);
  });

  it("importMany omite teléfonos ya registrados y es atómico", async () => {
    const repos = make();
    const [first] = await repos.customers.list();
    if (!first) throw new Error("sin semilla");
    const c = (id: string, phone: string) => ({
      id,
      name: id,
      phone,
      tags: [],
      createdAt: NOW.toISOString(),
    });
    const before = (await repos.customers.list()).length;
    const r = await repos.customers.importMany([
      c("n1", "+50570000001"),
      c("n2", first.phone),
      c("n3", "+50570000001"),
    ]);
    expect(r).toEqual({ created: 1 });
    expect(await repos.customers.list()).toHaveLength(before + 1);
    await expect(
      repos.customers.importMany([
        c("n4", "+50570000004"),
        c("n5", "no-es-telefono"),
      ]),
    ).rejects.toThrow();
    expect(await repos.customers.list()).toHaveLength(before + 1);
  });
});

describe("9.2 · catálogo público", () => {
  const SLUG = "tienda-demo";
  const form = (variantId: string, extra: Partial<CatalogRequest> = {}) => ({
    name: "Ana Visitante",
    phone: "+50577001122",
    items: [{ variantId, pack: "dozen" as const, packCount: 2 }],
    website: "",
    ...extra,
  });

  /** Primera variante con stock de un producto activo. */
  async function pickVariant(repos: MemoryRepos, minStock = 1) {
    for (const { product, variants } of await repos.products.list()) {
      const variant = variants.find((v) => v.stock >= minStock);
      if (product.active && variant) return { product, variant };
    }
    throw new Error("sin variante");
  }

  describe("getCatalog", () => {
    it("devuelve la tienda y solo prendas activas, con precio de venta", async () => {
      const repos = make();
      const catalog = await repos.publicCatalog.getCatalog(SLUG);
      const all = await repos.products.list();
      const active = all.filter((p) => p.product.active);
      expect(catalog.storeName).toBe("Casa Urbana");
      expect(catalog.whatsappPhone).toBe("+50588880000");
      expect(catalog.products).toHaveLength(active.length);
      const first = catalog.products[0];
      const source = all.find((p) => p.product.id === first?.id);
      expect(first?.price).toBe(source?.product.price);
    });

    it("no filtra el stock ni el precio mayorista", async () => {
      const repos = make();
      const catalog = await repos.publicCatalog.getCatalog(SLUG);
      const json = JSON.stringify(catalog);
      expect(json).not.toContain("wholesalePrice");
      expect(json).not.toContain('"stock"');
      expect(json).not.toContain("priceOverride");
    });

    it("marca disponible / agotado según el stock", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      await repos.products.updateStock(variant.id, 0);
      const catalog = await repos.publicCatalog.getCatalog(SLUG);
      const seen = catalog.products
        .flatMap((p) => p.variants)
        .find((v) => v.id === variant.id);
      expect(seen?.available).toBe(false);
      const other = catalog.products
        .flatMap((p) => p.variants)
        .some((v) => v.available);
      expect(other).toBe(true);
    });

    it("no incluye prendas inactivas", async () => {
      const repos = make();
      const { product, variants } = (await repos.products.list())[0] ?? {};
      if (!product || !variants) throw new Error("sin producto");
      await repos.products.save({
        product: { ...product, active: false },
        variants,
      });
      const catalog = await repos.publicCatalog.getCatalog(SLUG);
      expect(catalog.products.some((p) => p.id === product.id)).toBe(false);
    });

    it("link inexistente o catálogo apagado → NotFoundError", async () => {
      const repos = make();
      await expect(
        repos.publicCatalog.getCatalog("otra-tienda"),
      ).rejects.toBeInstanceOf(NotFoundError);
      await repos.settings.update({ catalogEnabled: false });
      await expect(repos.publicCatalog.getCatalog(SLUG)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });

    it("sin link definido nunca coincide", async () => {
      const repos = make();
      await repos.settings.update({ slug: undefined });
      await expect(repos.publicCatalog.getCatalog("")).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  describe("submitRequest", () => {
    it("crea un pedido Preguntó del canal catálogo, nuevo y con contacto", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      const before = (await repos.orders.list()).length;
      const receipt = await repos.publicCatalog.submitRequest(
        SLUG,
        form(variant.id),
      );
      const orders = await repos.orders.list();
      expect(orders).toHaveLength(before + 1);
      const order = orders.find((o) => o.number === receipt.orderNumber);
      expect(order).toMatchObject({
        status: "inquiry",
        channel: "catalogo",
        contactName: "Ana Visitante",
        contactPhone: "+50577001122",
        paidAmount: 0,
        deliveryFee: 0,
        discount: 0,
      });
      expect(order?.customerId).toBeUndefined();
      expect(order?.seenAt).toBeUndefined();
      expect((await repos.orders.list("inquiry")).map((o) => o.id)).toContain(
        order?.id,
      );
    });

    it("guarda la presentación y las unidades (2 docenas = 24)", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      const { orderNumber } = await repos.publicCatalog.submitRequest(
        SLUG,
        form(variant.id),
      );
      const order = (await repos.orders.list()).find(
        (o) => o.number === orderNumber,
      );
      expect(order?.items).toHaveLength(1);
      expect(order?.items[0]).toMatchObject({
        variantId: variant.id,
        qty: 24,
        pack: "dozen",
        packCount: 2,
      });
    });

    it("usa el precio de venta (nunca el mayorista) y calcula el total", async () => {
      const repos = make();
      const { product, variant } = await pickVariant(repos);
      const { orderNumber } = await repos.publicCatalog.submitRequest(
        SLUG,
        form(variant.id),
      );
      const order = (await repos.orders.list()).find(
        (o) => o.number === orderNumber,
      );
      const expected = variant.priceOverride ?? product.price;
      expect(order?.items[0]?.snapshot.unitPrice).toBe(expected);
      expect(order?.total).toBe(expected * 24);
    });

    it("no aparta ni descuenta stock", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      const before = await stockOf(repos, variant.id);
      await repos.publicCatalog.submitRequest(SLUG, form(variant.id));
      expect(await stockOf(repos, variant.id)).toBe(before);
    });

    it("acepta pedir más de lo que hay (el ajuste es al cotizar)", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      await repos.products.updateStock(variant.id, 2);
      await expect(
        repos.publicCatalog.submitRequest(SLUG, form(variant.id)),
      ).resolves.toBeTruthy();
      expect(await stockOf(repos, variant.id)).toBe(2);
    });

    it("teléfono de un cliente existente: se vincula sin cambiar sus datos", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      const [customer] = await repos.customers.list();
      if (!customer) throw new Error("sin cliente");
      const { orderNumber } = await repos.publicCatalog.submitRequest(
        SLUG,
        form(variant.id, { name: "Otro Nombre", phone: customer.phone }),
      );
      const order = (await repos.orders.list()).find(
        (o) => o.number === orderNumber,
      );
      expect(order?.customerId).toBe(customer.id);
      expect(order?.contactName).toBe("Otro Nombre");
      expect(await repos.customers.get(customer.id)).toEqual(customer);
    });

    it("teléfono nuevo: no crea cliente", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      const before = (await repos.customers.list()).length;
      await repos.publicCatalog.submitRequest(SLUG, form(variant.id));
      expect(await repos.customers.list()).toHaveLength(before);
    });

    it("el correlativo sigue al de los pedidos normales", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      const a = await repos.publicCatalog.submitRequest(SLUG, form(variant.id));
      const b = await repos.publicCatalog.submitRequest(SLUG, form(variant.id));
      expect(a.orderNumber).toBe("#0022");
      expect(b.orderNumber).toBe("#0023");
    });

    it("campo trampa lleno: responde igual pero no guarda nada", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      const before = (await repos.orders.list()).length;
      const receipt = await repos.publicCatalog.submitRequest(
        SLUG,
        form(variant.id, { website: "http://spam" }),
      );
      expect(receipt.orderNumber).toMatch(/^#\d{4,}$/);
      expect(await repos.orders.list()).toHaveLength(before);
    });

    describe("límites por hora (9.5)", () => {
      let clock = NOW;
      const makeClocked = () => {
        clock = NOW;
        let n = 0;
        return createMemoryRepos({
          storage: null,
          latencyMs: 0,
          now: () => clock,
          idFactory: () => `lim_${++n}`,
        });
      };

      it("un teléfono envía 3 por hora; la 4.ª → RateLimitError('phone') y no guarda", async () => {
        const repos = makeClocked();
        const { variant } = await pickVariant(repos);
        for (let i = 0; i < 3; i++) {
          await repos.publicCatalog.submitRequest(SLUG, form(variant.id));
        }
        const before = (await repos.orders.list()).length;
        const err = await repos.publicCatalog
          .submitRequest(SLUG, form(variant.id))
          .catch((e: unknown) => e);
        expect(err).toBeInstanceOf(RateLimitError);
        expect((err as RateLimitError).scope).toBe("phone");
        expect(await repos.orders.list()).toHaveLength(before);
      });

      it("otro teléfono sí puede, y pasada la hora el mismo vuelve a poder", async () => {
        const repos = makeClocked();
        const { variant } = await pickVariant(repos);
        for (let i = 0; i < 3; i++) {
          await repos.publicCatalog.submitRequest(SLUG, form(variant.id));
        }
        await expect(
          repos.publicCatalog.submitRequest(
            SLUG,
            form(variant.id, { phone: "+50577009999" }),
          ),
        ).resolves.toBeDefined();
        clock = new Date(NOW.getTime() + 61 * 60_000);
        await expect(
          repos.publicCatalog.submitRequest(SLUG, form(variant.id)),
        ).resolves.toBeDefined();
      });

      it("la tienda recibe como máximo 60 por hora aunque cambien de teléfono", async () => {
        const repos = makeClocked();
        const { variant } = await pickVariant(repos);
        for (let i = 0; i < 60; i++) {
          await repos.publicCatalog.submitRequest(
            SLUG,
            form(variant.id, {
              phone: `+5057700${String(i).padStart(4, "0")}`,
            }),
          );
        }
        const err = await repos.publicCatalog
          .submitRequest(SLUG, form(variant.id, { phone: "+50577990000" }))
          .catch((e: unknown) => e);
        expect(err).toBeInstanceOf(RateLimitError);
        expect((err as RateLimitError).scope).toBe("store");
      });

      it("el campo trampa y los pedidos que no son del catálogo no cuentan", async () => {
        const repos = makeClocked();
        const { variant } = await pickVariant(repos);
        for (let i = 0; i < 5; i++) {
          await repos.publicCatalog.submitRequest(
            SLUG,
            form(variant.id, { website: "http://spam" }),
          );
        }
        for (let i = 0; i < 3; i++) {
          await repos.publicCatalog.submitRequest(SLUG, form(variant.id));
        }
        await expect(
          repos.publicCatalog.submitRequest(SLUG, form(variant.id)),
        ).rejects.toBeInstanceOf(RateLimitError);
      });
    });

    it("catálogo apagado o link ajeno → NotFoundError y no guarda", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      const before = (await repos.orders.list()).length;
      await expect(
        repos.publicCatalog.submitRequest("otra-tienda", form(variant.id)),
      ).rejects.toBeInstanceOf(NotFoundError);
      await repos.settings.update({ catalogEnabled: false });
      await expect(
        repos.publicCatalog.submitRequest(SLUG, form(variant.id)),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(await repos.orders.list()).toHaveLength(before);
    });

    it("variante inexistente o de una prenda inactiva → NotFoundError", async () => {
      const repos = make();
      await expect(
        repos.publicCatalog.submitRequest(SLUG, form("no-existe")),
      ).rejects.toBeInstanceOf(NotFoundError);
      const { product, variant } = await pickVariant(repos);
      const all = await repos.products.get(product.id);
      await repos.products.save({
        product: { ...all.product, active: false },
        variants: all.variants,
      });
      await expect(
        repos.publicCatalog.submitRequest(SLUG, form(variant.id)),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("rechaza solicitudes que rompen los límites", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos);
      const before = (await repos.orders.list()).length;
      const tooMany = {
        items: [
          { variantId: variant.id, pack: "dozen" as const, packCount: 20 },
          { variantId: variant.id, pack: "unit" as const, packCount: 1 },
        ],
      };
      await expect(
        repos.publicCatalog.submitRequest(SLUG, form(variant.id, tooMany)),
      ).rejects.toThrow();
      await expect(
        repos.publicCatalog.submitRequest(
          SLUG,
          form(variant.id, { items: [] }),
        ),
      ).rejects.toThrow();
      await expect(
        repos.publicCatalog.submitRequest(
          SLUG,
          form(variant.id, { name: "A" }),
        ),
      ).rejects.toThrow();
      expect(await repos.orders.list()).toHaveLength(before);
    });
  });

  describe("convertir la solicitud en cotización (update)", () => {
    it("conserva el contacto y el canal; el resto es una cotización normal", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos, 2);
      const { orderNumber } = await repos.publicCatalog.submitRequest(
        SLUG,
        form(variant.id, {
          items: [{ variantId: variant.id, pack: "unit", packCount: 1 }],
        }),
      );
      const request = (await repos.orders.list()).find(
        (o) => o.number === orderNumber,
      );
      if (!request) throw new Error("sin solicitud");
      const quoted = await repos.orders.update(request.id, {
        channel: "catalogo",
        status: "quoted",
        items: [{ variantId: variant.id, qty: 2 }],
      });
      expect(quoted.id).toBe(request.id);
      expect(quoted.status).toBe("quoted");
      expect(quoted.number).toBe(orderNumber);
      expect(quoted.contactName).toBe("Ana Visitante");
      expect(quoted.contactPhone).toBe("+50577001122");
      expect(quoted.items[0]?.qty).toBe(2);
    });

    it("apartar una solicitud descuenta stock como cualquier pedido", async () => {
      const repos = make();
      const { variant } = await pickVariant(repos, 2);
      const before = await stockOf(repos, variant.id);
      const { orderNumber } = await repos.publicCatalog.submitRequest(
        SLUG,
        form(variant.id, {
          items: [{ variantId: variant.id, pack: "unit", packCount: 2 }],
        }),
      );
      const request = (await repos.orders.list()).find(
        (o) => o.number === orderNumber,
      );
      if (!request) throw new Error("sin solicitud");
      await repos.orders.transition(request.id, "reserved");
      expect(await stockOf(repos, variant.id)).toBe(before - 2);
    });
  });

  it("las solicitudes sobreviven a una recarga (persistencia)", async () => {
    const storage = fakeStorage();
    const repos = make(storage);
    const { variant } = await pickVariant(repos);
    const { orderNumber } = await repos.publicCatalog.submitRequest(
      SLUG,
      form(variant.id),
    );
    const again = make(storage);
    const order = (await again.orders.list()).find(
      (o) => o.number === orderNumber,
    );
    expect(order?.items[0]?.pack).toBe("dozen");
    expect(order?.contactPhone).toBe("+50577001122");
  });

  it("datos guardados antes de la Etapa 3 (sin campos nuevos) siguen cargando", async () => {
    const storage = fakeStorage();
    const seed = createSeed(NOW);
    const {
      catalogEnabled: _a,
      slug: _b,
      whatsappPhone: _c,
      ...old
    } = seed.settings;
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: 1, data: { ...seed, settings: old } }),
    );
    const repos = make(storage);
    const settings = await repos.settings.get();
    expect(settings.catalogEnabled).toBe(false);
    expect(settings.slug).toBeUndefined();
    expect(await repos.metrics.counts()).toMatchObject({ orders: 21 });
  });
});

describe("9.4a · marcar vista y vincular cliente", () => {
  const SLUG = "tienda-demo";

  async function newRequest(repos: MemoryRepos, phone = "+50577001122") {
    const [first] = await repos.products.list();
    const variant = first?.variants.find((v) => v.stock > 0);
    if (!variant) throw new Error("sin variante");
    const { orderNumber } = await repos.publicCatalog.submitRequest(SLUG, {
      name: "Ana Visitante",
      phone,
      items: [{ variantId: variant.id, pack: "dozen", packCount: 2 }],
      website: "",
    });
    const order = (await repos.orders.list()).find(
      (o) => o.number === orderNumber,
    );
    if (!order) throw new Error("sin pedido");
    return order;
  }

  it("markSeen escribe la fecha y no toca nada más", async () => {
    const repos = make();
    const order = await newRequest(repos);
    expect(order.seenAt).toBeUndefined();
    const seen = await repos.orders.markSeen(order.id);
    expect(seen.seenAt).toBe(NOW.toISOString());
    expect({ ...seen, seenAt: undefined, updatedAt: "" }).toEqual({
      ...order,
      seenAt: undefined,
      updatedAt: "",
    });
  });

  it("markSeen es idempotente: no vuelve a escribir una solicitud ya vista", async () => {
    let tick = 0;
    const repos = createMemoryRepos({
      storage: null,
      latencyMs: 0,
      now: () => new Date(NOW.getTime() + tick * 60_000),
      idFactory: () => `n_${++tick}`,
    });
    const order = await newRequest(repos);
    const first = await repos.orders.markSeen(order.id);
    tick += 10;
    const second = await repos.orders.markSeen(order.id);
    expect(second.seenAt).toBe(first.seenAt);
    expect(second.updatedAt).toBe(first.updatedAt);
  });

  it("markSeen de un pedido inexistente → NotFoundError", async () => {
    await expect(make().orders.markSeen("no-existe")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("setCustomer vincula y conserva prendas, presentación y contacto", async () => {
    const repos = make();
    const order = await newRequest(repos);
    const [customer] = await repos.customers.list();
    if (!customer) throw new Error("sin cliente");
    const linked = await repos.orders.setCustomer(order.id, customer.id);
    expect(linked.customerId).toBe(customer.id);
    expect(linked.items).toEqual(order.items);
    expect(linked.items[0]).toMatchObject({ pack: "dozen", packCount: 2 });
    expect(linked.contactName).toBe("Ana Visitante");
    expect(linked.status).toBe("inquiry");
    expect(linked.total).toBe(order.total);
  });

  it("setCustomer con pedido o cliente inexistente → NotFoundError y no cambia nada", async () => {
    const repos = make();
    const order = await newRequest(repos);
    await expect(
      repos.orders.setCustomer(order.id, "no-existe"),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      repos.orders.setCustomer("no-existe", "c"),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect((await repos.orders.get(order.id)).customerId).toBeUndefined();
  });

  it("cotizar una solicitud (update) conserva el cliente vinculado y el contacto", async () => {
    const repos = make();
    const order = await newRequest(repos);
    const [customer] = await repos.customers.list();
    if (!customer) throw new Error("sin cliente");
    await repos.orders.setCustomer(order.id, customer.id);
    const quoted = await repos.orders.update(order.id, {
      customerId: customer.id,
      channel: "catalogo",
      status: "quoted",
      items: order.items.map((i) => ({ variantId: i.variantId, qty: 2 })),
    });
    expect(quoted.customerId).toBe(customer.id);
    expect(quoted.contactPhone).toBe("+50577001122");
    expect(quoted.channel).toBe("catalogo");
  });
});

describe("10.2 · lista de espera (mock)", () => {
  async function variants(repos: MemoryRepos) {
    const all = (await repos.products.list()).flatMap((p) => p.variants);
    const out = all.find((v) => v.stock === 0);
    const inStock = all.find((v) => v.stock >= 2);
    if (!out || !inStock) throw new Error("el seed debe tener ambas");
    return { out, inStock };
  }

  it("marca la línea como 'esperando' solo si la variante no alcanzaba", async () => {
    const repos = make();
    const { out, inStock } = await variants(repos);
    const order = await repos.orders.create({
      channel: "whatsapp",
      status: "inquiry",
      items: [
        { variantId: out.id, qty: 1 },
        { variantId: inStock.id, qty: 1 },
      ],
    });
    expect(
      order.items.find((i) => i.variantId === out.id)?.askedOutOfStock,
    ).toBe(true);
    expect(
      order.items.find((i) => i.variantId === inStock.id)?.askedOutOfStock,
    ).toBeUndefined();
    // Pedir más de lo que hay también cuenta ("pidió 5, hay 2").
    const more = await repos.orders.create({
      channel: "whatsapp",
      status: "inquiry",
      items: [{ variantId: inStock.id, qty: inStock.stock + 1 }],
    });
    expect(more.items[0]?.askedOutOfStock).toBe(true);
  });

  it("markRestockNotified guarda la fecha, es idempotente y no toca el resto", async () => {
    let clock = NOW;
    const repos = createMemoryRepos({
      storage: null,
      latencyMs: 0,
      now: () => clock,
      idFactory: (() => {
        let n = 0;
        return () => `w_${++n}`;
      })(),
    });
    const { out } = await variants(repos);
    const order = await repos.orders.create({
      channel: "whatsapp",
      status: "inquiry",
      items: [{ variantId: out.id, qty: 1 }],
    });
    const first = await repos.orders.markRestockNotified(order.id, out.id);
    expect(first.items[0]?.restockNotifiedAt).toBe(NOW.toISOString());
    clock = new Date(NOW.getTime() + 3_600_000);
    const again = await repos.orders.markRestockNotified(order.id, out.id);
    expect(again.items[0]?.restockNotifiedAt).toBe(NOW.toISOString());
    expect(again).toMatchObject({
      status: "inquiry",
      total: order.total,
      updatedAt: order.updatedAt,
    });
    expect((await repos.orders.get(order.id)).items[0]?.restockNotifiedAt).toBe(
      NOW.toISOString(),
    );
  });

  it("conserva 'esperando' y 'ya avisé' al volver a cotizar la misma variante", async () => {
    const repos = make();
    const { out, inStock } = await variants(repos);
    const order = await repos.orders.create({
      channel: "whatsapp",
      status: "inquiry",
      items: [{ variantId: out.id, qty: 1 }],
    });
    await repos.orders.markRestockNotified(order.id, out.id);
    const requoted = await repos.orders.update(order.id, {
      channel: "whatsapp",
      status: "quoted",
      items: [
        { variantId: out.id, qty: 1 },
        { variantId: inStock.id, qty: 1 },
      ],
    });
    const kept = requoted.items.find((i) => i.variantId === out.id);
    expect(kept?.askedOutOfStock).toBe(true);
    expect(kept?.restockNotifiedAt).toBeDefined();
    const added = requoted.items.find((i) => i.variantId === inStock.id);
    expect(added?.askedOutOfStock).toBeUndefined();
    expect(added?.restockNotifiedAt).toBeUndefined();
  });

  it("NotFoundError si el pedido o la variante no existen en él", async () => {
    const repos = make();
    const { out, inStock } = await variants(repos);
    const order = await repos.orders.create({
      channel: "whatsapp",
      status: "inquiry",
      items: [{ variantId: out.id, qty: 1 }],
    });
    await expect(
      repos.orders.markRestockNotified("no-existe", out.id),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      repos.orders.markRestockNotified(order.id, inStock.id),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("los pedidos del catálogo público no marcan espera", async () => {
    const repos = make();
    const { inStock } = await variants(repos);
    const { orderNumber } = await repos.publicCatalog.submitRequest(
      "tienda-demo",
      {
        name: "Ana Visitante",
        phone: "+50577001122",
        items: [{ variantId: inStock.id, pack: "unit", packCount: 1 }],
        website: "",
      },
    );
    const order = (await repos.orders.list()).find(
      (o) => o.number === orderNumber,
    );
    expect(order?.items[0]?.askedOutOfStock).toBeUndefined();
  });
});
