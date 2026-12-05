import { describe, expect, it } from "vitest";
import { createMemoryRepos } from "../../data/mock/memoryRepos";
import { createSeed } from "../../data/mock/seed";
import {
  groupByStatus,
  isOverdue,
  orderBalance,
  sortNewestFirst,
  statusFromParam,
  summarizeFunnel,
  summarizeItems,
} from "./logic";

const NOW = new Date("2026-12-04T15:00:00.000Z");
const seedOrders = () => createSeed(NOW).orders;

describe("embudo con el seed", () => {
  it("conteos, montos y por cobrar por estado (sin cancelados)", () => {
    const f = summarizeFunnel(seedOrders());
    expect(f.inquiry).toEqual({
      count: 3,
      total: 223_000,
      receivable: 223_000,
    });
    expect(f.quoted).toEqual({ count: 4, total: 507_000, receivable: 507_000 });
    expect(f.reserved).toEqual({
      count: 6,
      total: 1_207_000,
      receivable: 707_000,
    });
    expect(f.delivered).toEqual({ count: 6, total: 1_041_000, receivable: 0 });
  });

  it("cada lista va del más reciente al más antiguo", () => {
    const groups = groupByStatus(seedOrders());
    for (const list of Object.values(groups)) {
      const dates = list.map((o) => o.createdAt);
      expect(dates).toEqual([...dates].sort().reverse());
    }
    expect(groups.reserved.every((o) => o.status === "reserved")).toBe(true);
  });

  it("sortNewestFirst no muta la entrada", () => {
    const input = seedOrders();
    const before = input.map((o) => o.id);
    sortNewestFirst(input);
    expect(input.map((o) => o.id)).toEqual(before);
  });
});

describe("pedidos creados desde el cotizador (4.4) en el embudo", () => {
  it("aparecen primero en su columna, con número correlativo", async () => {
    const repos = createMemoryRepos({
      storage: null,
      latencyMs: 0,
      now: () => NOW,
    });
    const before = summarizeFunnel(await repos.orders.list());

    const reserved = await repos.orders.create({
      channel: "whatsapp",
      items: [{ variantId: "var_camiseta_S_blanco", qty: 1 }],
      status: "reserved",
      initialPayment: { amount: 10_000, method: "efectivo" },
    });
    const quoted = await repos.orders.create({
      channel: "whatsapp",
      items: [{ variantId: "var_camiseta_S_blanco", qty: 1 }],
    });

    const groups = groupByStatus(await repos.orders.list());
    const after = summarizeFunnel(await repos.orders.list());
    expect(groups.reserved[0].id).toBe(reserved.id);
    expect(groups.reserved[0].number).toBe("#0022");
    expect(groups.quoted[0].id).toBe(quoted.id);
    expect(groups.quoted[0].number).toBe("#0023");
    expect(after.reserved.count).toBe(before.reserved.count + 1);
    expect(after.reserved.receivable).toBe(
      before.reserved.receivable + reserved.total - 10_000,
    );
    expect(after.quoted.total).toBe(before.quoted.total + quoted.total);
  });
});

describe("helpers", () => {
  it("statusFromParam: slug válido, o la primera pestaña", () => {
    expect(statusFromParam("apartado")).toBe("reserved");
    expect(statusFromParam("entregado")).toBe("delivered");
    expect(statusFromParam("pregunto")).toBe("inquiry");
    expect(statusFromParam("cancelado")).toBe("inquiry");
    expect(statusFromParam(null)).toBe("inquiry");
  });

  const item = (qty: number, productName: string, size: string) => ({
    qty,
    snapshot: { productName, size, color: "Azul", unitPrice: 100 },
  });

  it("summarizeItems limita a 2 líneas y cuenta el resto", () => {
    expect(summarizeItems([item(2, "Camisa", "M")])).toBe("2× Camisa M");
    expect(
      summarizeItems([item(1, "A", "S"), item(1, "B", "M"), item(3, "C", "L")]),
    ).toBe("1× A S, 1× B M +1 más");
    expect(summarizeItems([])).toBe("");
  });

  it("orderBalance y isOverdue", () => {
    expect(orderBalance({ total: 1000, paidAmount: 400 })).toBe(600);
    expect(orderBalance({ total: 1000, paidAmount: 1000 })).toBe(0);
    expect(isOverdue("2026-12-03T23:59:59.000Z", NOW)).toBe(true);
    expect(isOverdue("2026-12-05T23:59:59.000Z", NOW)).toBe(false);
    expect(isOverdue(undefined, NOW)).toBe(false);
  });
});
