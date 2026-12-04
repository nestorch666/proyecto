import { describe, expect, it } from "vitest";
import {
  allowedTransitions,
  canTransition,
  isFinalStatus,
  planTransition,
} from "./orderStatus";
import { ORDER_STATUSES } from "./schemas";

const VALID: [string, string][] = [
  ["inquiry", "quoted"],
  ["inquiry", "reserved"],
  ["inquiry", "delivered"],
  ["inquiry", "cancelled"],
  ["quoted", "reserved"],
  ["quoted", "delivered"],
  ["quoted", "cancelled"],
  ["reserved", "delivered"],
  ["reserved", "cancelled"],
];

describe("transiciones", () => {
  it("válidas e inválidas (matriz completa)", () => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        const expected = VALID.some(([f, t]) => f === from && t === to);
        expect(canTransition(from, to), `${from}→${to}`).toBe(expected);
      }
    }
  });
  it("estados finales", () => {
    expect(isFinalStatus("delivered")).toBe(true);
    expect(isFinalStatus("cancelled")).toBe(true);
    expect(isFinalStatus("reserved")).toBe(false);
    expect(allowedTransitions("cancelled")).toEqual([]);
  });
});

describe("planTransition", () => {
  const items = [
    { variantId: "a", qty: 2 },
    { variantId: "b", qty: 1 },
    { variantId: "a", qty: 1 },
  ];
  const stock = { a: 5, b: 1 };

  it("transición inválida devuelve error tipado", () => {
    expect(planTransition("delivered", "reserved", items, stock)).toEqual({
      ok: false,
      error: { code: "invalid_transition", from: "delivered", to: "reserved" },
    });
  });
  it("apartar descuenta (agrupando variantes repetidas)", () => {
    const r = planTransition("quoted", "reserved", items, stock);
    expect(r).toEqual({
      ok: true,
      effect: {
        deltas: [
          { variantId: "a", delta: -3 },
          { variantId: "b", delta: -1 },
        ],
      },
    });
  });
  it("apartar sin stock suficiente devuelve insufficient_stock", () => {
    const r = planTransition("quoted", "reserved", items, { a: 2, b: 1 });
    expect(r).toEqual({
      ok: false,
      error: {
        code: "insufficient_stock",
        shortages: [{ variantId: "a", requested: 3, available: 2 }],
      },
    });
  });
  it("variante sin registro de stock cuenta como 0", () => {
    const r = planTransition("inquiry", "reserved", items, {});
    expect(r.ok).toBe(false);
  });
  it("cancelar un apartado devuelve el stock", () => {
    const r = planTransition("reserved", "cancelled", items, stock);
    expect(r).toEqual({
      ok: true,
      effect: {
        deltas: [
          { variantId: "a", delta: 3 },
          { variantId: "b", delta: 1 },
        ],
      },
    });
  });
  it("entregar desde apartado no toca stock", () => {
    expect(planTransition("reserved", "delivered", items, stock)).toEqual({
      ok: true,
      effect: { deltas: [] },
    });
  });
  it("entregar directo desde cotizado descuenta", () => {
    const r = planTransition("quoted", "delivered", items, stock);
    expect(r.ok && r.effect.deltas).toEqual([
      { variantId: "a", delta: -3 },
      { variantId: "b", delta: -1 },
    ]);
  });
  it("entregar directo sin stock falla", () => {
    const r = planTransition("inquiry", "delivered", items, { a: 0, b: 0 });
    expect(r.ok).toBe(false);
  });
  it("cancelar no apartado no toca stock; preguntó→cotizado tampoco", () => {
    expect(planTransition("quoted", "cancelled", items, stock)).toEqual({
      ok: true,
      effect: { deltas: [] },
    });
    expect(planTransition("inquiry", "quoted", items, stock)).toEqual({
      ok: true,
      effect: { deltas: [] },
    });
  });
});
