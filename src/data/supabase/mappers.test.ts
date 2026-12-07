import { describe, expect, it } from "vitest";
import {
  customerFromRow,
  customerToInsert,
  customerToUpdate,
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
