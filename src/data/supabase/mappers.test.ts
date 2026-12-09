import { describe, expect, it } from "vitest";
import {
  customerFromRow,
  customerToInsert,
  customerToUpdate,
  formatOrderNumber,
  orderFromRow,
  orderInputToRpc,
  paymentFromRow,
  productFromRow,
  productToInsert,
  productToUpdate,
  settingsFromRow,
  settingsToUpdate,
  variantFromRow,
  variantToUpdate,
} from "./mappers";
import { photoPathFromUrl } from "./photos";
import type { Tables } from "./types";

const productRow: Tables<"products"> = {
  id: "11111111-1111-4111-8111-111111111111",
  store_id: "22222222-2222-4222-8222-222222222222",
  name: "Camisa",
  category: "Camisas",
  photo_url: null,
  price: 4550,
  wholesale_price: null,
  active: true,
  created_at: "2026-01-02T03:04:05.123456+00:00",
  updated_at: "2026-01-02T03:04:05.123456+00:00",
};

describe("mappers de catálogo", () => {
  it("fila → dominio: null pasa a ausente y el dinero queda en centavos", () => {
    const p = productFromRow(productRow);
    expect(p.photoUrl).toBeUndefined();
    expect(p.wholesalePrice).toBeUndefined();
    expect(p.price).toBe(4550);
  });

  it("dominio → fila: ausente pasa a null y no se envían columnas protegidas", () => {
    const p = productFromRow(productRow);
    const update = productToUpdate(p);
    expect(update).toEqual({
      name: "Camisa",
      category: "Camisas",
      photo_url: null,
      price: 4550,
      wholesale_price: null,
      active: true,
    });
    // `store_id` y `created_at` no son actualizables (GRANT de 0002): solo van al insertar.
    expect(update).not.toHaveProperty("store_id");
    expect(update).not.toHaveProperty("created_at");
    expect(productToInsert(p, "store-x")).toMatchObject({
      id: p.id,
      store_id: "store-x",
      created_at: p.createdAt,
    });
  });

  it("variante: priceOverride ↔ price_override", () => {
    const v = variantFromRow({
      id: "33333333-3333-4333-8333-333333333333",
      store_id: productRow.store_id,
      product_id: productRow.id,
      size: "M",
      color: "Negro",
      stock: 3,
      price_override: 9000,
      created_at: productRow.created_at,
      updated_at: productRow.created_at,
    });
    expect(v.priceOverride).toBe(9000);
    expect(variantToUpdate(v)).toEqual({
      size: "M",
      color: "Negro",
      stock: 3,
      price_override: 9000,
    });
  });
});

describe("mappers de ajustes", () => {
  it("ida y vuelta conserva todos los campos", () => {
    const row: Tables<"settings"> = {
      store_id: productRow.store_id,
      store_name: "Moda Lupe",
      currency: "NIO",
      locale: "es-NI",
      default_delivery_fee: 5000,
      whatsapp_template: "Hola {cliente}",
      reservation_days: 7,
      payment_info: "BAC 123",
      catalog_enabled: true,
      slug: "moda-lupe",
      whatsapp_phone: "+50588123456",
      created_at: productRow.created_at,
      updated_at: productRow.created_at,
    };
    const s = settingsFromRow(row);
    expect(s.storeName).toBe("Moda Lupe");
    expect(settingsToUpdate(s)).toEqual({
      store_name: "Moda Lupe",
      currency: "NIO",
      locale: "es-NI",
      default_delivery_fee: 5000,
      whatsapp_template: "Hola {cliente}",
      reservation_days: 7,
      payment_info: "BAC 123",
      catalog_enabled: true,
      slug: "moda-lupe",
      whatsapp_phone: "+50588123456",
    });
  });

  it("sin catálogo configurado: slug y WhatsApp vacíos ↔ null", () => {
    const row: Tables<"settings"> = {
      store_id: productRow.store_id,
      store_name: "Moda Lupe",
      currency: "NIO",
      locale: "es-NI",
      default_delivery_fee: 0,
      whatsapp_template: "",
      reservation_days: 7,
      payment_info: "",
      catalog_enabled: false,
      slug: null,
      whatsapp_phone: null,
      created_at: productRow.created_at,
      updated_at: productRow.created_at,
    };
    const s = settingsFromRow(row);
    expect(s.catalogEnabled).toBe(false);
    expect(s.slug).toBeUndefined();
    expect(s.whatsappPhone).toBeUndefined();
    expect(settingsToUpdate(s)).toMatchObject({
      catalog_enabled: false,
      slug: null,
      whatsapp_phone: null,
    });
  });
});

describe("photoPathFromUrl", () => {
  it("extrae la ruta del bucket de la URL pública", () => {
    expect(
      photoPathFromUrl(
        "https://x.supabase.co/storage/v1/object/public/product-photos/abc/def.webp",
      ),
    ).toBe("abc/def.webp");
  });
  it("devuelve null para URLs que no son del bucket", () => {
    expect(photoPathFromUrl("/demo/camisa.svg")).toBeNull();
  });
});

describe("mappers de clientes", () => {
  const row: Tables<"customers"> = {
    id: "44444444-4444-4444-8444-444444444444",
    store_id: productRow.store_id,
    name: "Ana",
    phone: "+50588123456",
    usual_size: null,
    tags: ["vip", "mayorista"],
    notes: null,
    created_at: productRow.created_at,
    updated_at: productRow.created_at,
  };

  it("fila → dominio: null pasa a ausente y las etiquetas se conservan", () => {
    const c = customerFromRow(row);
    expect(c.usualSize).toBeUndefined();
    expect(c.notes).toBeUndefined();
    expect(c.tags).toEqual(["vip", "mayorista"]);
  });

  it("dominio → fila: sin columnas protegidas al actualizar", () => {
    const c = customerFromRow(row);
    const update = customerToUpdate({
      ...c,
      usualSize: "M",
      notes: "Prefiere azul",
    });
    expect(update).toEqual({
      name: "Ana",
      phone: "+50588123456",
      usual_size: "M",
      tags: ["vip", "mayorista"],
      notes: "Prefiere azul",
    });
    expect(update).not.toHaveProperty("store_id");
    expect(customerToInsert(c, "store-x")).toMatchObject({
      id: c.id,
      store_id: "store-x",
      created_at: c.createdAt,
    });
  });
});

describe("mappers de pedidos", () => {
  const orderRow = {
    id: "55555555-5555-4555-8555-555555555555",
    store_id: productRow.store_id,
    number: 42,
    customer_id: null,
    status: "reserved" as const,
    channel: "whatsapp" as const,
    delivery_fee: 2000,
    discount: 500,
    total: 16500,
    paid_amount: 4000,
    due_date: "2026-01-09T03:04:05+00:00",
    contact_name: null,
    contact_phone: null,
    seen_at: null,
    created_at: productRow.created_at,
    updated_at: productRow.created_at,
    status_changed_at: productRow.created_at,
    order_items: [
      {
        id: "i2",
        store_id: productRow.store_id,
        order_id: "55555555-5555-4555-8555-555555555555",
        variant_id: "v2",
        position: 1,
        product_name: "Gorra",
        size: "U",
        color: "Negro",
        unit_price: 5000,
        qty: 1,
        pack: null,
        pack_count: null,
        created_at: productRow.created_at,
      },
      {
        id: "i1",
        store_id: productRow.store_id,
        order_id: "55555555-5555-4555-8555-555555555555",
        variant_id: "v1",
        position: 0,
        product_name: "Camisa",
        size: "M",
        color: "Azul",
        unit_price: 10000,
        qty: 2,
        pack: null,
        pack_count: null,
        created_at: productRow.created_at,
      },
    ],
  };

  it("número correlativo → '#0042' (y crece sin cortarse)", () => {
    expect(formatOrderNumber(42)).toBe("#0042");
    expect(formatOrderNumber(1)).toBe("#0001");
    expect(formatOrderNumber(12345)).toBe("#12345");
  });

  it("fila → pedido: ítems en orden de posición con su snapshot", () => {
    const o = orderFromRow(orderRow);
    expect(o.number).toBe("#0042");
    expect(o.customerId).toBeUndefined();
    expect(o.dueDate).toBe("2026-01-09T03:04:05+00:00");
    expect(o.items.map((i) => i.snapshot.productName)).toEqual([
      "Camisa",
      "Gorra",
    ]);
    expect(o.items[0]).toEqual({
      variantId: "v1",
      snapshot: {
        productName: "Camisa",
        size: "M",
        color: "Azul",
        unitPrice: 10000,
      },
      qty: 2,
    });
    expect(o.total).toBe(16500);
    expect(o.paidAmount).toBe(4000);
  });

  it("pedido normal: sin presentación ni contacto", () => {
    const o = orderFromRow(orderRow);
    expect(o.contactName).toBeUndefined();
    expect(o.contactPhone).toBeUndefined();
    expect(o.seenAt).toBeUndefined();
    expect(o.items[0]?.pack).toBeUndefined();
    expect(o.items[0]?.packCount).toBeUndefined();
  });

  it("solicitud del catálogo: canal, contacto y presentación por ítem", () => {
    const [first] = orderRow.order_items;
    if (!first) throw new Error("fixture");
    const o = orderFromRow({
      ...orderRow,
      status: "inquiry",
      channel: "catalogo",
      contact_name: "Ana Pérez",
      contact_phone: "+50588123456",
      order_items: [{ ...first, qty: 24, pack: "dozen", pack_count: 2 }],
    });
    expect(o.channel).toBe("catalogo");
    expect(o.contactName).toBe("Ana Pérez");
    expect(o.contactPhone).toBe("+50588123456");
    expect(o.seenAt).toBeUndefined();
    expect(o.items[0]).toMatchObject({ qty: 24, pack: "dozen", packCount: 2 });
  });

  it("pago: fila → dominio", () => {
    const p = paymentFromRow({
      id: "pay1",
      store_id: productRow.store_id,
      order_id: orderRow.id,
      amount: 4000,
      method: "pago_movil",
      created_at: productRow.created_at,
    });
    expect(p).toMatchObject({
      orderId: orderRow.id,
      amount: 4000,
      method: "pago_movil",
    });
  });

  it("CreateOrderInput → JSON de la RPC (solo variantId y qty por línea)", () => {
    const json = orderInputToRpc({
      channel: "instagram",
      customerId: "c1",
      items: [{ variantId: "v1", qty: 2 }],
      discount: { type: "percent", value: 10 },
      status: "reserved",
      initialPayment: { amount: 1000, method: "efectivo" },
    });
    expect(json).toMatchObject({
      channel: "instagram",
      customerId: "c1",
      items: [{ variantId: "v1", qty: 2 }],
      discount: { type: "percent", value: 10 },
      status: "reserved",
      initialPayment: { amount: 1000, method: "efectivo" },
    });
    // JSON.stringify descarta los undefined (la RPC aplica sus valores por defecto).
    expect(JSON.parse(JSON.stringify(json))).not.toHaveProperty("deliveryFee");
  });
});
