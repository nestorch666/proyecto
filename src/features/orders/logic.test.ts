import { describe, expect, it } from "vitest";
import { createMemoryRepos } from "../../data/mock/memoryRepos";
import { createSeed } from "../../data/mock/seed";
import { canTransition } from "../../domain/orderStatus";
import type { OrderStatus } from "../../domain/schemas";
import {
  describeOrderShortage,
  describeTransition,
  groupByStatus,
  isOverdue,
  itemsSubtotal,
  nextStatus,
  orderBalance,
  otherTransitions,
  reservationDueDate,
  sortNewestFirst,
  statusFromParam,
  statusHistory,
  summarizeFunnel,
  summarizeItems,
  toOrderMessageInput,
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

describe("5.2 · transiciones desde la UI", () => {
  const ALL: OrderStatus[] = [
    "inquiry",
    "quoted",
    "reserved",
    "delivered",
    "cancelled",
  ];
  const ctx = { reservationDays: 7, now: NOW, hasCustomer: true };

  it("botón principal sigue el embudo; los finales no tienen", () => {
    expect(nextStatus("inquiry")).toBe("quoted");
    expect(nextStatus("quoted")).toBe("reserved");
    expect(nextStatus("reserved")).toBe("delivered");
    expect(nextStatus("delivered")).toBeUndefined();
    expect(nextStatus("cancelled")).toBeUndefined();
  });

  it("principal + menú cubren exactamente las transiciones del §6", () => {
    for (const from of ALL) {
      const offered = [nextStatus(from), ...otherTransitions(from)].filter(
        (x): x is OrderStatus => x !== undefined,
      );
      const allowed = ALL.filter((to) => canTransition(from, to));
      expect([...offered].sort()).toEqual([...allowed].sort());
    }
    expect(otherTransitions("inquiry")).toEqual([
      "reserved",
      "delivered",
      "cancelled",
    ]);
    expect(otherTransitions("reserved")).toEqual(["cancelled"]);
  });

  it("describeTransition explica el efecto en stock", () => {
    const d = (from: OrderStatus, to: OrderStatus) =>
      describeTransition(from, to, ctx).description;
    expect(d("quoted", "reserved")).toMatch(
      /descontará del stock.*7 días.*vence el 11 dic 2026/,
    );
    expect(d("inquiry", "delivered")).toMatch(/se descontará del stock/);
    expect(d("reserved", "delivered")).toMatch(/ya estaba descontado/);
    expect(d("reserved", "cancelled")).toMatch(/devolverá al stock/);
    expect(d("quoted", "cancelled")).toMatch(/stock no cambia/);
    expect(d("inquiry", "quoted")).toMatch(/cotizado.*no cambia/);
    expect(describeTransition("reserved", "cancelled", ctx)).toMatchObject({
      title: "Cancelar pedido",
      danger: true,
    });
    expect(describeTransition("quoted", "reserved", ctx)).toMatchObject({
      title: "Mover a Apartado",
      danger: false,
    });
  });

  it("avisa al apartar sin cliente y usa singular de día", () => {
    expect(
      describeTransition("quoted", "reserved", { ...ctx, hasCustomer: false })
        .warning,
    ).toMatch(/no tiene cliente/);
    expect(
      describeTransition("quoted", "reserved", ctx).warning,
    ).toBeUndefined();
    expect(
      describeTransition("quoted", "reserved", { ...ctx, reservationDays: 1 })
        .description,
    ).toContain("1 día");
  });

  it("reservationDueDate = ahora + días (misma fórmula que el repo)", () => {
    expect(reservationDueDate(NOW, 7)).toBe("2026-12-11T15:00:00.000Z");
  });

  it("describeOrderShortage nombra prenda, talla y color", () => {
    const items = [
      {
        variantId: "v1",
        snapshot: {
          productName: "Jean",
          size: "30",
          color: "Negro",
          unitPrice: 1,
        },
      },
    ];
    expect(
      describeOrderShortage(
        [{ variantId: "v1", requested: 2, available: 0 }],
        items,
      ),
    ).toBe("No hay stock suficiente. Jean (30, Negro): pediste 2 y quedan 0.");
  });

  it("statusHistory: creado, y el último cambio solo si es distinto", () => {
    expect(
      statusHistory({ status: "quoted", createdAt: "a", statusChangedAt: "a" }),
    ).toEqual([{ label: "Creado como cotizado", at: "a" }]);
    expect(
      statusHistory({
        status: "reserved",
        createdAt: "a",
        statusChangedAt: "b",
      }),
    ).toEqual([
      { label: "Pedido creado", at: "a" },
      { label: "Pasó a apartado", at: "b" },
    ]);
  });

  it("subtotal y mensaje salen del pedido real del seed", () => {
    const order = seedOrders().find((o) => o.status === "reserved");
    if (!order) throw new Error("sin apartado en el seed");
    expect(
      itemsSubtotal(order.items) - order.discount + order.deliveryFee,
    ).toBe(order.total);
    const msg = toOrderMessageInput(
      order,
      { name: "Ana Pérez" },
      {
        storeName: "Casa Urbana",
        currency: "NIO",
        locale: "es-NI",
      },
    );
    expect(msg.orderNumber).toBe(order.number);
    expect(msg.lines).toHaveLength(order.items.length);
    expect(msg.total).toBe(order.total);
    expect(msg.dueDate).toBe(order.dueDate);
  });
});
