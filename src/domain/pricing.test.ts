import { describe, expect, it } from "vitest";
import {
  computePricing,
  DEFAULT_WHOLESALE_MIN_QTY,
  isWholesaleApplicable,
  resolveDiscount,
  totalQty,
  unitPrice,
} from "./pricing";

const product = { price: 10_000, wholesalePrice: 8_000 };

describe("mayorista (regla mixta)", () => {
  it("el mínimo por defecto es 3", () => {
    expect(DEFAULT_WHOLESALE_MIN_QTY).toBe(3);
  });
  it("suma prendas de modelos/tallas distintos", () => {
    expect(totalQty([{ qty: 1 }, { qty: 1 }, { qty: 1 }])).toBe(3);
  });
  it("2 prendas minorista: no aplica", () => {
    expect(isWholesaleApplicable(2, { tags: ["minorista"] })).toBe(false);
  });
  it("3 prendas: aplica sin importar el cliente", () => {
    expect(isWholesaleApplicable(3)).toBe(true);
    expect(isWholesaleApplicable(3, null)).toBe(true);
  });
  it("cliente mayorista: aplica con 1 prenda (sin distinguir mayúsculas)", () => {
    expect(isWholesaleApplicable(1, { tags: ["Mayorista"] })).toBe(true);
  });
  it("el mínimo es configurable", () => {
    expect(isWholesaleApplicable(5, null, { wholesaleMinQty: 6 })).toBe(false);
    expect(isWholesaleApplicable(6, null, { wholesaleMinQty: 6 })).toBe(true);
  });
});

describe("unitPrice", () => {
  it("minorista usa precio base", () => {
    expect(unitPrice(product, {}, false)).toBe(10_000);
  });
  it("mayorista usa precio mayorista", () => {
    expect(unitPrice(product, {}, true)).toBe(8_000);
  });
  it("sin precio mayorista cae al base", () => {
    expect(unitPrice({ price: 10_000 }, {}, true)).toBe(10_000);
  });
  it("priceOverride manda sobre todo", () => {
    expect(unitPrice(product, { priceOverride: 5_000 }, true)).toBe(5_000);
  });
});

describe("computePricing", () => {
  const lines = [
    { unitPrice: 1_999, qty: 2 },
    { unitPrice: 5_001, qty: 1 },
  ];
  it("subtotal, delivery, total y saldo", () => {
    const r = computePricing({ lines, deliveryFee: 500, paidAmount: 3_000 });
    expect(r.subtotal).toBe(8_999);
    expect(r.total).toBe(9_499);
    expect(r.balance).toBe(6_499);
  });
  it("descuento por porcentaje redondeado al centavo", () => {
    const r = computePricing({
      lines,
      discount: { type: "percent", value: 10 },
    });
    expect(r.discount).toBe(900); // 899.9 → 900
    expect(r.total).toBe(8_099);
  });
  it("descuento no supera el subtotal", () => {
    expect(resolveDiscount(1_000, { type: "amount", value: 5_000 })).toBe(
      1_000,
    );
    expect(resolveDiscount(1_000, { type: "amount", value: -5 })).toBe(0);
  });
  it("saldo no baja de 0 si pagó de más", () => {
    expect(computePricing({ lines, paidAmount: 99_999 }).balance).toBe(0);
  });
  it("pedido vacío", () => {
    expect(computePricing({ lines: [] }).total).toBe(0);
  });
});
