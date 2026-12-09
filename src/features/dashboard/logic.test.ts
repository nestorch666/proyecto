import { describe, expect, it } from "vitest";
import { createMemoryRepos } from "../../data/mock/memoryRepos";
import { createSeed } from "../../data/mock/seed";
import type { Order } from "../../domain/schemas";
import {
  CATALOG_CARD_LIMIT,
  computeDashboard,
  orderUnits,
  topSizes,
  unitsLabel,
} from "./logic";

// Hora local fija: los cálculos son por día de calendario del dispositivo.
const NOW = new Date(2026, 11, 4, 15, 0);
const DAY = 86_400_000;
const seed = createSeed(NOW);
const metrics = computeDashboard({ ...seed, now: NOW });

function order(partial: Partial<Order> & Pick<Order, "status">): Order {
  return {
    id: "o1",
    number: "#0001",
    channel: "whatsapp",
    items: [],
    deliveryFee: 0,
    discount: 0,
    total: 10_000,
    paidAmount: 0,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    statusChangedAt: NOW.toISOString(),
    ...partial,
  };
}

const item = (size: string, qty: number) => ({
  variantId: "v",
  snapshot: { productName: "X", size, color: "Negro", unitPrice: 1000 },
  qty,
});

describe("computeDashboard con el seed (fecha fija)", () => {
  it("ventas cerradas hoy: solo entregados hoy", () => {
    expect(metrics.salesToday).toEqual({ count: 1, amount: 116_000 });
  });

  it("dinero en apartados y por cobrar", () => {
    expect(metrics.reservedCount).toBe(6);
    expect(metrics.reservedAmount).toBe(1_207_000);
    expect(metrics.receivable).toBe(707_000);
  });

  it("apartados por vencer (≤ 2 días): el vencido primero", () => {
    expect(metrics.dueSoon).toHaveLength(2);
    expect(metrics.dueSoon[0]).toMatchObject({
      number: "#0008",
      days: -1,
      balance: 146_000,
    });
    expect(metrics.dueSoon[1]).toMatchObject({ number: "#0009", days: 2 });
  });

  it("tallas más consultadas: hoy y 7 días, incluye consultas", () => {
    expect(metrics.topSizes.today).toEqual([
      { size: "XL", count: 7 },
      { size: "M", count: 3 },
    ]);
    expect(metrics.topSizes.week).toEqual([
      { size: "M", count: 10 },
      { size: "L", count: 9 },
      { size: "XL", count: 8 },
      { size: "S", count: 6 },
      { size: "28", count: 2 },
    ]);
  });

  it("stock bajo: agotadas primero, luego última unidad", () => {
    const low = metrics.lowStock;
    expect(low).toHaveLength(8);
    expect(low.slice(0, 3).every((v) => v.stock === 0)).toBe(true);
    expect(low.slice(3).every((v) => v.stock === 1)).toBe(true);
    expect(low[0]).toMatchObject({ productName: "Hoodie urbano", size: "L" });
  });
});

describe("casos límite", () => {
  const base = { products: [], variants: [], now: NOW };

  it("apartado vencido cuenta como por vencer; 3 días no", () => {
    const due = (d: number) => new Date(NOW.getTime() + d * DAY).toISOString();
    const orders = [
      order({ id: "a", number: "#0001", status: "reserved", dueDate: due(-1) }),
      order({ id: "b", number: "#0002", status: "reserved", dueDate: due(0) }),
      order({ id: "c", number: "#0003", status: "reserved", dueDate: due(3) }),
      order({ id: "d", number: "#0004", status: "reserved" }),
    ];
    const r = computeDashboard({ ...base, orders });
    expect(r.dueSoon.map((o) => o.days)).toEqual([-1, 0]);
  });

  it("entregado ayer o un apartado no son venta de hoy", () => {
    const yesterday = new Date(2026, 11, 3, 23, 0).toISOString();
    const r = computeDashboard({
      ...base,
      orders: [
        order({ status: "delivered", statusChangedAt: yesterday }),
        order({ id: "p", status: "reserved" }),
      ],
    });
    expect(r.salesToday).toEqual({ count: 0, amount: 0 });
  });

  it("la ventana de 7 días incluye hoy y 6 días atrás", () => {
    const at = (d: number) => new Date(2026, 11, 4 - d, 9, 0).toISOString();
    const orders = [
      order({
        id: "a",
        createdAt: at(6),
        status: "inquiry",
        items: [item("M", 1)],
      }),
      order({
        id: "b",
        createdAt: at(7),
        status: "inquiry",
        items: [item("L", 1)],
      }),
    ];
    expect(topSizes(orders, 7, NOW)).toEqual([{ size: "M", count: 1 }]);
  });

  it("tallas: suma cantidades, desempata por talla y limita a 5", () => {
    const sizes = ["S", "M", "L", "XL", "28", "30"];
    const orders = [
      order({ status: "inquiry", items: sizes.map((s) => item(s, 1)) }),
    ];
    const top = topSizes(orders, 1, NOW);
    expect(top).toHaveLength(5);
    expect(top[0].size).toBe("28");
  });

  it("stock bajo ignora productos inactivos", () => {
    const product = (active: boolean) =>
      ({ ...seed.products[0], id: "p", active }) as never;
    const variants = [{ ...seed.variants[0], productId: "p", stock: 1 }];
    expect(
      computeDashboard({
        orders: [],
        products: [product(false)],
        variants,
        now: NOW,
      }).lowStock,
    ).toHaveLength(0);
    expect(
      computeDashboard({
        orders: [],
        products: [product(true)],
        variants,
        now: NOW,
      }).lowStock,
    ).toHaveLength(1);
  });
});

describe("MetricsRepo.dashboard (mock)", () => {
  it("usa la fecha del repositorio y refleja cambios de pedidos", async () => {
    const repos = createMemoryRepos({
      now: () => NOW,
      latencyMs: 0,
      storage: null,
    });
    const before = await repos.metrics.dashboard();
    expect(before).toEqual(metrics);
    const quoted = (await repos.orders.list()).find(
      (o) => o.status === "quoted",
    );
    if (!quoted) throw new Error("seed sin cotizados");
    await repos.orders.transition(quoted.id, "reserved");
    const after = await repos.metrics.dashboard();
    expect(after.reservedCount).toBe(7);
    expect(after.reservedAmount).toBe(before.reservedAmount + quoted.total);
  });
});

describe("9.4b · tarjeta de solicitudes", () => {
  it("orderUnits suma las unidades de todas las líneas", () => {
    const o = order({
      status: "inquiry",
      items: [item("M", 24), item("L", 3)],
    });
    expect(orderUnits(o)).toBe(27);
    expect(orderUnits({ items: [] })).toBe(0);
  });

  it("unitsLabel singular y plural", () => {
    expect(unitsLabel(1)).toBe("1 prenda");
    expect(unitsLabel(24)).toBe("24 prendas");
  });

  it("muestra como máximo 3", () => {
    expect(CATALOG_CARD_LIMIT).toBe(3);
  });
});
