import { describe, expect, it } from "vitest";
import { createMemoryRepos } from "../../data/mock/memoryRepos";
import { createSeed } from "../../data/mock/seed";
import { canTransition } from "../../domain/orderStatus";
import type { Customer, Order, OrderStatus } from "../../domain/schemas";
import {
  canReceivePayment,
  canRemindPayment,
  centsToInput,
  contactLabel,
  customerForOrder,
  daysUntilDue,
  describeOrderShortage,
  describeTransition,
  dueState,
  expiredReservations,
  groupByStatus,
  isFullyPaidReservation,
  isNewCatalogRequest,
  isOverdue,
  itemQuantityText,
  itemsSubtotal,
  newCatalogRequests,
  nextStatus,
  orderBalance,
  otherTransitions,
  releasePlan,
  reservationDueDate,
  sortNewestFirst,
  statusFromParam,
  statusHistory,
  summarizeFunnel,
  summarizeItems,
  toOrderMessageInput,
  validatePayment,
  waitingByVariant,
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
    const local = new Date(2026, 11, 4, 15, 0); // 4 dic, 15:00 hora local
    const at = (day: number, h = 12) =>
      new Date(2026, 11, day, h).toISOString();
    expect(isOverdue(at(3, 23), local)).toBe(true);
    expect(isOverdue(at(4, 9), local)).toBe(false); // hoy, aunque la hora ya pasó
    expect(isOverdue(at(5), local)).toBe(false);
    expect(isOverdue(undefined, local)).toBe(false);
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

describe("5.3 · seguimiento de apartados", () => {
  const now = new Date(2026, 11, 4, 15, 0);
  const due = (day: number, h = 23) =>
    new Date(2026, 11, day, h, 59).toISOString();

  it("daysUntilDue cuenta días de calendario, no horas", () => {
    expect(daysUntilDue(due(4, 8), now)).toBe(0);
    expect(daysUntilDue(due(5, 0), now)).toBe(1);
    expect(daysUntilDue(due(11), now)).toBe(7);
    expect(daysUntilDue(due(1), now)).toBe(-3);
  });

  it("dueState: etiqueta y tono por cercanía", () => {
    expect(dueState(undefined, now)).toBeUndefined();
    expect(dueState(due(4), now)).toMatchObject({
      label: "Vence hoy",
      tone: "warning",
      overdue: false,
    });
    expect(dueState(due(5), now)).toMatchObject({
      label: "Vence mañana",
      tone: "warning",
    });
    expect(dueState(due(6), now)).toMatchObject({
      label: "Vence en 2 días",
      tone: "warning",
    });
    expect(dueState(due(11), now)).toMatchObject({
      label: "Vence en 7 días",
      tone: "neutral",
    });
    expect(dueState(due(3), now)).toMatchObject({
      label: "Vencido hace 1 día",
      tone: "danger",
      overdue: true,
    });
    expect(dueState(due(1), now)).toMatchObject({
      label: "Vencido hace 3 días",
      overdue: true,
    });
  });

  it("validatePayment: > 0, ≤ saldo (igual al saldo es válido)", () => {
    expect(validatePayment("20", 10000)).toEqual({ amount: 2000 });
    expect(validatePayment("100", 10000)).toEqual({ amount: 10000 });
    expect(validatePayment("100,01", 10000).error).toBe(
      "El abono no puede superar el saldo",
    );
    expect(validatePayment("", 10000).error).toBe("Escribe un monto mayor a 0");
    expect(validatePayment("0", 10000).error).toBe(
      "Escribe un monto mayor a 0",
    );
    expect(validatePayment("abc", 10000).error).toBe(
      "Escribe un monto mayor a 0",
    );
    expect(validatePayment("5", 0).error).toBe("Este pedido ya está pagado");
  });

  it("centsToInput ida y vuelta con validatePayment", () => {
    expect(centsToInput(64000)).toBe("640");
    expect(centsToInput(1050)).toBe("10.5");
    expect(centsToInput(0)).toBe("");
    expect(validatePayment(centsToInput(1050), 1050)).toEqual({ amount: 1050 });
  });

  it("quién puede abonar, recordar y ser entregado", () => {
    const res = { status: "reserved" as const, total: 1000, paidAmount: 400 };
    expect(canReceivePayment(res)).toBe(true);
    expect(canReceivePayment({ ...res, paidAmount: 1000 })).toBe(false);
    expect(canReceivePayment({ ...res, status: "quoted" })).toBe(false);
    expect(
      canReceivePayment({ ...res, status: "delivered", paidAmount: 0 }),
    ).toBe(false);
    expect(canReceivePayment({ ...res, status: "cancelled" })).toBe(false);
    expect(canRemindPayment(res, true)).toBe(true);
    expect(canRemindPayment(res, false)).toBe(false);
    expect(canRemindPayment({ ...res, paidAmount: 1000 }, true)).toBe(false);
    expect(isFullyPaidReservation({ ...res, paidAmount: 1000 })).toBe(true);
    expect(isFullyPaidReservation(res)).toBe(false);
    expect(
      isFullyPaidReservation({ ...res, status: "quoted", paidAmount: 1000 }),
    ).toBe(false);
  });
});

describe("9.4a · solicitudes del catálogo", () => {
  const base = seedOrders()[0] as Order;
  const request = (patch: Partial<Order> = {}): Order => ({
    ...base,
    id: "r1",
    status: "inquiry",
    channel: "catalogo",
    customerId: undefined,
    contactName: "Ana Visitante",
    contactPhone: "+50577001122",
    seenAt: undefined,
    ...patch,
  });

  it("isNewCatalogRequest: solo catálogo, en Preguntó y sin vista", () => {
    expect(isNewCatalogRequest(request())).toBe(true);
    expect(isNewCatalogRequest(request({ seenAt: NOW.toISOString() }))).toBe(
      false,
    );
    expect(isNewCatalogRequest(request({ channel: "whatsapp" }))).toBe(false);
    expect(isNewCatalogRequest(request({ status: "quoted" }))).toBe(false);
  });

  it("newCatalogRequests: filtra y deja las más recientes primero", () => {
    const old = request({ id: "a", createdAt: "2026-12-01T10:00:00.000Z" });
    const recent = request({ id: "b", createdAt: "2026-12-03T10:00:00.000Z" });
    const seen = request({ id: "c", seenAt: NOW.toISOString() });
    const normal = request({ id: "d", channel: "whatsapp" });
    expect(
      newCatalogRequests([old, seen, recent, normal]).map((o) => o.id),
    ).toEqual(["b", "a"]);
    expect(newCatalogRequests([])).toEqual([]);
  });

  it("contactLabel: cliente, si no contacto, si no 'Sin cliente'", () => {
    expect(contactLabel(request(), "Marlon")).toBe("Marlon");
    expect(contactLabel(request())).toBe("Ana Visitante");
    expect(contactLabel(request({ contactName: undefined }))).toBe(
      "Sin cliente",
    );
  });

  it("itemQuantityText: con presentación y sin ella", () => {
    expect(itemQuantityText({ qty: 24, pack: "dozen", packCount: 2 })).toBe(
      "2 docenas (24 u.)",
    );
    expect(itemQuantityText({ qty: 3, pack: "unit", packCount: 3 })).toBe(
      "3 unidades",
    );
    expect(itemQuantityText({ qty: 3 })).toBe("3");
  });

  it("customerForOrder: el vinculado, si no el del mismo teléfono", () => {
    const ana = { id: "c1", name: "Ana", phone: "+50577001122" } as Customer;
    const beto = { id: "c2", name: "Beto", phone: "+50577003344" } as Customer;
    expect(customerForOrder(request({ customerId: "c2" }), [ana, beto])).toBe(
      beto,
    );
    expect(customerForOrder(request(), [beto, ana])).toBe(ana);
    expect(customerForOrder(request(), [beto])).toBeUndefined();
    expect(
      customerForOrder(request({ contactPhone: undefined }), [ana]),
    ).toBeUndefined();
    // un cliente vinculado que ya no existe no se reemplaza por el del teléfono
    expect(
      customerForOrder(request({ customerId: "borrado" }), [ana]),
    ).toBeUndefined();
  });

  it("toOrderMessageInput saluda con el contacto si no hay cliente guardado", () => {
    const settings = { storeName: "Casa", currency: "NIO", locale: "es-NI" };
    expect(
      toOrderMessageInput(request(), undefined, settings).customerName,
    ).toBe("Ana Visitante");
    expect(
      toOrderMessageInput(request(), { name: "Ana Pérez" }, settings)
        .customerName,
    ).toBe("Ana Pérez");
  });
});

describe("10.2 · waitingByVariant", () => {
  const cust = (id: string, name: string, phone: string): Customer => ({
    id,
    name,
    phone,
    tags: [],
    createdAt: NOW.toISOString(),
  });
  /** Agotadas: v1, v2 y v3 sin stock. */
  const OUT = new Map([
    ["v1", 0],
    ["v2", 0],
    ["v3", 0],
  ]);
  const ana = cust("c-ana", "Ana Pérez", "+50588000001");
  const line = (
    variantId: string,
    extra: Partial<Order["items"][number]> = {},
  ): Order["items"][number] => ({
    variantId,
    snapshot: {
      productName: "Camisa",
      size: "L",
      color: "Azul",
      unitPrice: 1000,
    },
    qty: 1,
    ...extra,
  });
  const ord = (id: string, over: Partial<Order> = {}): Order => ({
    id,
    number: `#${id.padStart(4, "0")}`,
    status: "inquiry",
    channel: "whatsapp",
    items: [line("v1")],
    deliveryFee: 0,
    discount: 0,
    total: 1000,
    paidAmount: 0,
    createdAt: `2026-12-0${id}T10:00:00.000Z`,
    updatedAt: NOW.toISOString(),
    statusChangedAt: NOW.toISOString(),
    ...over,
  });

  it("junta por persona: dos consultas de la misma clienta cuentan una vez", () => {
    const m = waitingByVariant(
      [
        ord("1", { customerId: "c-ana" }),
        ord("2", { customerId: "c-ana", status: "quoted" }),
      ],
      [ana],
      OUT,
    );
    const people = m.get("v1") ?? [];
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({
      name: "Ana Pérez",
      phone: "+50588000001",
      customerId: "c-ana",
      orderIds: ["1", "2"],
      since: "2026-12-01T10:00:00.000Z",
    });
  });

  it("un pedido sin cliente se une al cliente que tiene ese teléfono", () => {
    const m = waitingByVariant(
      [
        ord("1", { customerId: "c-ana" }),
        ord("2", { contactName: "Ana V.", contactPhone: "+50588000001" }),
      ],
      [ana],
      OUT,
    );
    expect(m.get("v1")).toHaveLength(1);
    expect(m.get("v1")?.[0]?.orderIds).toEqual(["1", "2"]);
  });

  it("sin cliente: por teléfono del contacto; sin nada, cada pedido es una persona", () => {
    const m = waitingByVariant(
      [
        ord("1", { contactName: "Luz", contactPhone: "+50577000000" }),
        ord("2", { contactName: "Luz Otra", contactPhone: "+50577000000" }),
        ord("3"),
        ord("4"),
      ],
      [],
      OUT,
    );
    const people = m.get("v1") ?? [];
    expect(people.map((p) => p.name)).toEqual(["Luz", undefined, undefined]);
    expect(people[0]?.orderIds).toEqual(["1", "2"]);
    expect(people[1]?.phone).toBeUndefined();
  });

  it("la más antigua primero", () => {
    const m = waitingByVariant(
      [
        ord("3", { contactPhone: "+50577000003" }),
        ord("1", { contactPhone: "+50577000001" }),
        ord("2", { contactPhone: "+50577000002" }),
      ],
      [],
      OUT,
    );
    expect(m.get("v1")?.map((p) => p.phone)).toEqual([
      "+50577000001",
      "+50577000002",
      "+50577000003",
    ]);
  });

  it("excluye lo que sí alcanza y los pedidos que ya no son consulta/cotización", () => {
    const orders = [
      ord("1", { items: [line("v1", { qty: 2 })] }),
      ord("2", { status: "reserved" }),
      ord("3", { status: "delivered" }),
      ord("4", { status: "cancelled" }),
    ];
    // Con 1 en stock, la línea de 2 sigue esperando; con 2 ya no.
    expect(
      waitingByVariant(orders, [], new Map([["v1", 1]])).get("v1"),
    ).toHaveLength(1);
    expect(waitingByVariant(orders, [], new Map([["v1", 2]])).size).toBe(0);
    expect(
      waitingByVariant(orders, [], new Map([["v1", 0]])).get("v1"),
    ).toHaveLength(1);
    // Variante desconocida: no cuenta.
    expect(waitingByVariant(orders, [], new Map()).size).toBe(0);
  });

  it("separa por variante y solo cuenta las que faltan", () => {
    const m = waitingByVariant(
      [
        ord("1", {
          customerId: "c-ana",
          items: [line("v1"), line("v2")],
        }),
        ord("2", { customerId: "c-ana", items: [line("v3")] }),
      ],
      [ana],
      new Map([
        ["v1", 0],
        ["v2", 5],
        ["v3", 0],
      ]),
    );
    expect([...m.keys()].sort()).toEqual(["v1", "v3"]);
  });

  it("no muta las entradas", () => {
    const orders = [ord("2"), ord("1")];
    waitingByVariant(orders, [], OUT);
    expect(orders.map((o) => o.id)).toEqual(["2", "1"]);
  });
});

describe("10.4 · liberar apartados vencidos", () => {
  const NOW10 = new Date(2026, 11, 10, 15, 0, 0);
  const day = (offset: number) =>
    new Date(2026, 11, 10 + offset, 12, 0, 0).toISOString();
  const line = (
    variantId: string,
    qty: number,
    size = "L",
  ): Order["items"][number] => ({
    variantId,
    snapshot: {
      productName: "Camisa",
      size,
      color: "Azul",
      unitPrice: 1000,
    },
    qty,
  });
  const res = (id: string, over: Partial<Order> = {}): Order => ({
    id,
    number: `#${id}`,
    status: "reserved",
    channel: "whatsapp",
    items: [line("v1", 1)],
    deliveryFee: 0,
    discount: 0,
    total: 1000,
    paidAmount: 0,
    dueDate: day(-1),
    createdAt: day(-10),
    updatedAt: day(-10),
    statusChangedAt: day(-10),
    ...over,
  });

  it("solo apartados con fecha límite pasada; vence hoy todavía vale; el más atrasado primero", () => {
    const list = expiredReservations(
      [
        res("a", { dueDate: day(-1) }),
        res("b", { dueDate: day(0) }),
        res("c", { dueDate: day(-5) }),
        res("d", { dueDate: undefined }),
        res("e", { status: "quoted", dueDate: day(-9) }),
        res("f", { status: "delivered", dueDate: day(-9) }),
        res("g", { dueDate: day(3) }),
      ],
      NOW10,
    );
    expect(list.map((o) => o.id)).toEqual(["c", "a"]);
  });

  it("no muta la entrada", () => {
    const orders = [
      res("a", { dueDate: day(-1) }),
      res("c", { dueDate: day(-5) }),
    ];
    expiredReservations(orders, NOW10);
    expect(orders.map((o) => o.id)).toEqual(["a", "c"]);
  });

  it("releasePlan junta el stock por variante y suma las prendas", () => {
    const plan = releasePlan([
      res("a", { items: [line("v1", 2), line("v2", 1, "M")] }),
      res("b", { items: [line("v1", 3)] }),
    ]);
    expect(plan.units).toBe(6);
    expect(plan.stock).toEqual([
      {
        variantId: "v1",
        productName: "Camisa",
        size: "L",
        color: "Azul",
        qty: 5,
      },
      {
        variantId: "v2",
        productName: "Camisa",
        size: "M",
        color: "Azul",
        qty: 1,
      },
    ]);
    expect(plan.withPayment).toEqual([]);
  });

  it("releasePlan marca los apartados con dinero cobrado", () => {
    const a = res("a", { paidAmount: 500 });
    const b = res("b");
    expect(releasePlan([a, b]).withPayment).toEqual([a]);
  });

  it("releasePlan sin pedidos: vacío", () => {
    expect(releasePlan([])).toEqual({ stock: [], units: 0, withPayment: [] });
  });
});
