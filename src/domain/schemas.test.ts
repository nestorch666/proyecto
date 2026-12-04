import { describe, expect, it } from "vitest";
import { ORDER_STATUS_LABELS } from "./labels";
import {
  CustomerSchema,
  PaymentSchema,
  ProductSchema,
  VariantSchema,
} from "./schemas";

const now = "2026-12-04T10:00:00.000Z";

describe("schemas", () => {
  it("acepta un producto válido y rechaza precios con decimales", () => {
    const base = {
      id: "p1",
      name: "Blusa",
      category: "Blusas",
      price: 2500,
      active: true,
      createdAt: now,
    };
    expect(ProductSchema.safeParse(base).success).toBe(true);
    expect(ProductSchema.safeParse({ ...base, price: 25.5 }).success).toBe(
      false,
    );
  });
  it("variante: stock entero ≥ 0", () => {
    const v = {
      id: "v1",
      productId: "p1",
      size: "M",
      color: "Negro",
      stock: 0,
    };
    expect(VariantSchema.safeParse(v).success).toBe(true);
    expect(VariantSchema.safeParse({ ...v, stock: -1 }).success).toBe(false);
  });
  it("cliente: teléfono E.164 y mensajes en español", () => {
    const c = {
      id: "c1",
      name: "Ana",
      phone: "+584141234567",
      tags: [],
      createdAt: now,
    };
    expect(CustomerSchema.safeParse(c).success).toBe(true);
    const bad = CustomerSchema.safeParse({ ...c, phone: "0414" });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toBe("Teléfono inválido");
  });
  it("abono debe ser > 0", () => {
    const p = {
      id: "a",
      orderId: "o",
      amount: 0,
      method: "efectivo",
      createdAt: now,
    };
    expect(PaymentSchema.safeParse(p).success).toBe(false);
  });
  it("hay etiqueta para cada estado", () => {
    expect(Object.keys(ORDER_STATUS_LABELS)).toHaveLength(5);
  });
});
