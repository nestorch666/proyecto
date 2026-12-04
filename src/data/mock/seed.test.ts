import { describe, expect, it } from "vitest";
import { isWholesaleApplicable, totalQty } from "../../domain/pricing";
import {
  CustomerSchema,
  ORDER_STATUSES,
  OrderSchema,
  PaymentSchema,
  ProductSchema,
  StoreSettingsSchema,
  VariantSchema,
} from "../../domain/schemas";
import { createSeed } from "./seed";

const NOW = new Date("2026-12-04T15:00:00.000Z");
const seed = createSeed(NOW);

describe("seed", () => {
  it("es válido según zod", () => {
    expect(() => StoreSettingsSchema.parse(seed.settings)).not.toThrow();
    for (const p of seed.products) ProductSchema.parse(p);
    for (const v of seed.variants) VariantSchema.parse(v);
    for (const c of seed.customers) CustomerSchema.parse(c);
    for (const o of seed.orders) OrderSchema.parse(o);
    for (const p of seed.payments) PaymentSchema.parse(p);
  });

  it("es determinista para el mismo `now`", () => {
    expect(createSeed(NOW)).toEqual(seed);
  });

  it("usa córdobas y teléfonos +505 de 8 dígitos", () => {
    expect(seed.settings.currency).toBe("NIO");
    for (const c of seed.customers) expect(c.phone).toMatch(/^\+505\d{8}$/);
    expect(new Set(seed.customers.map((c) => c.phone)).size).toBe(
      seed.customers.length,
    );
  });

  it("catálogo: 8–10 productos y variantes con alertas de stock", () => {
    expect(seed.products.length).toBeGreaterThanOrEqual(8);
    expect(seed.products.length).toBeLessThanOrEqual(10);
    expect(
      seed.variants.filter((v) => v.stock === 0).length,
    ).toBeGreaterThanOrEqual(3);
    expect(
      seed.variants.filter((v) => v.stock === 1).length,
    ).toBeGreaterThanOrEqual(3);
    for (const p of seed.products) {
      expect(p.wholesalePrice).toBeDefined();
      expect(p.wholesalePrice as number).toBeLessThan(p.price);
    }
  });

  it("clientes: al menos 10, minoristas y mayoristas, con notas de envío", () => {
    expect(seed.customers.length).toBeGreaterThanOrEqual(10);
    expect(seed.customers.some((c) => c.tags.includes("mayorista"))).toBe(true);
    expect(seed.customers.some((c) => c.tags.includes("minorista"))).toBe(true);
    expect(seed.customers.every((c) => (c.notes ?? "").length > 0)).toBe(true);
  });

  it("pedidos: al menos 2 por estado y varios de hoy", () => {
    for (const status of ORDER_STATUSES) {
      expect(
        seed.orders.filter((o) => o.status === status).length,
        status,
      ).toBeGreaterThanOrEqual(2);
    }
    const today = seed.orders.filter(
      (o) => new Date(o.createdAt).toDateString() === NOW.toDateString(),
    );
    expect(today.length).toBeGreaterThanOrEqual(3);
  });

  it("pedidos: referencias válidas, números únicos y totales coherentes", () => {
    const variantIds = new Set(seed.variants.map((v) => v.id));
    const customerIds = new Set(seed.customers.map((c) => c.id));
    expect(new Set(seed.orders.map((o) => o.number)).size).toBe(
      seed.orders.length,
    );
    for (const o of seed.orders) {
      expect(customerIds.has(o.customerId as string)).toBe(true);
      for (const it of o.items) expect(variantIds.has(it.variantId)).toBe(true);
      const sub = o.items.reduce(
        (a, it) => a + it.snapshot.unitPrice * it.qty,
        0,
      );
      expect(o.total).toBe(sub - o.discount + o.deliveryFee);
    }
  });

  it("regla mayorista: ≥3 prendas o cliente mayorista usa precio mayorista", () => {
    const productByName = new Map(seed.products.map((p) => [p.name, p]));
    for (const o of seed.orders) {
      const customer = seed.customers.find((c) => c.id === o.customerId);
      const wholesale = isWholesaleApplicable(totalQty(o.items), customer);
      for (const it of o.items) {
        const variant = seed.variants.find((v) => v.id === it.variantId);
        if (variant?.priceOverride !== undefined) continue;
        const p = productByName.get(it.snapshot.productName);
        expect(it.snapshot.unitPrice).toBe(
          wholesale ? p?.wholesalePrice : p?.price,
        );
      }
    }
  });

  it("abonos: suman paidAmount; apartados con saldo; entregados pagados", () => {
    for (const o of seed.orders) {
      const paid = seed.payments
        .filter((p) => p.orderId === o.id)
        .reduce((a, p) => a + p.amount, 0);
      expect(paid).toBe(o.paidAmount);
      if (o.status === "reserved") {
        expect(o.paidAmount).toBeGreaterThan(0);
        expect(o.paidAmount).toBeLessThan(o.total);
        expect(o.dueDate).toBeDefined();
      }
      if (o.status === "delivered") expect(o.paidAmount).toBe(o.total);
    }
  });
});
