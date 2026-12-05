import { describe, expect, it } from "vitest";
import type { Customer, Order } from "../../domain/schemas";
import { collectTags, filterCustomers, summarizeCustomers } from "./logic";

const mk = (name: string, phone: string, tags: string[]): Customer => ({
  id: crypto.randomUUID(),
  name,
  phone,
  tags,
  createdAt: "2026-01-01T00:00:00.000Z",
});
const ana = mk("Ana Pérez", "+50588881234", ["minorista"]);
const luis = mk("Luis Gómez", "+50577775678", ["mayorista", "vip"]);

const order = (p: Partial<Order>): Order => ({
  id: crypto.randomUUID(),
  number: "#0001",
  status: "reserved",
  channel: "whatsapp",
  items: [],
  deliveryFee: 0,
  discount: 0,
  total: 10000,
  paidAmount: 0,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  statusChangedAt: "2026-12-01T00:00:00.000Z",
  ...p,
});

describe("filterCustomers", () => {
  const all = [ana, luis];
  it("busca por nombre sin acentos", () => {
    expect(filterCustomers(all, "perez", null)).toEqual([ana]);
  });
  it("busca por los últimos 4 dígitos", () => {
    expect(filterCustomers(all, "5678", null)).toEqual([luis]);
  });
  it("filtra por etiqueta", () => {
    expect(filterCustomers(all, "", "mayorista")).toEqual([luis]);
  });
  it("combina búsqueda y etiqueta", () => {
    expect(filterCustomers(all, "ana", "mayorista")).toEqual([]);
  });
});

describe("collectTags", () => {
  it("ordena conocidas primero y luego libres", () => {
    expect(
      collectTags([ana, luis, mk("X", "+50500000000", ["zapatos"])]),
    ).toEqual(["minorista", "mayorista", "vip", "zapatos"]);
  });
});

describe("summarizeCustomers", () => {
  it("suma saldos de apartados y toma la última entrega", () => {
    const s = summarizeCustomers([
      order({ customerId: ana.id, total: 10000, paidAmount: 4000 }),
      order({ customerId: ana.id, total: 5000, paidAmount: 0 }),
      order({
        customerId: ana.id,
        status: "delivered",
        total: 9999,
        paidAmount: 9999,
        statusChangedAt: "2026-11-01T00:00:00.000Z",
      }),
      order({ customerId: ana.id, status: "cancelled" }),
    ]).get(ana.id);
    expect(s?.pendingBalance).toBe(11000);
    expect(s?.lastPurchaseAt).toBe("2026-11-01T00:00:00.000Z");
  });
  it("ignora pedidos sin cliente", () => {
    expect(summarizeCustomers([order({})]).size).toBe(0);
  });
});
