import { describe, expect, it } from "vitest";
import type { Customer, Order } from "../../domain/schemas";
import {
  collectTags,
  customerStats,
  filterCustomers,
  INACTIVE_DAYS,
  inactiveCustomers,
  ordersOfCustomer,
  STALE_QUOTE_DAYS,
  staleQuotes,
  summarizeCustomers,
} from "./logic";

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

describe("customerStats / ordersOfCustomer", () => {
  const orders = [
    order({ customerId: ana.id, status: "delivered", total: 5000 }),
    order({ customerId: ana.id, status: "delivered", total: 2500 }),
    order({
      customerId: ana.id,
      status: "reserved",
      total: 10000,
      paidAmount: 4000,
      createdAt: "2026-12-03T00:00:00.000Z",
    }),
    order({ customerId: ana.id, status: "cancelled", total: 9999 }),
    order({ customerId: luis.id, status: "delivered", total: 777 }),
  ];

  it("filtra por cliente y ordena por fecha desc", () => {
    const list = ordersOfCustomer(orders, ana.id);
    expect(list).toHaveLength(4);
    expect(list[0]?.createdAt).toBe("2026-12-03T00:00:00.000Z");
  });

  it("suma entregados, cuenta todo y calcula saldo de apartados", () => {
    expect(customerStats(ordersOfCustomer(orders, ana.id))).toEqual({
      totalPurchased: 7500,
      orderCount: 4,
      pendingBalance: 6000,
    });
  });

  it("cliente sin pedidos", () => {
    expect(customerStats([])).toEqual({
      totalPurchased: 0,
      orderCount: 0,
      pendingBalance: 0,
    });
  });
});

describe("10.3 · seguimiento", () => {
  const NOW = new Date("2026-12-10T12:00:00.000Z");
  const ago = (days: number) =>
    new Date(NOW.getTime() - days * 86_400_000).toISOString();
  const o = (
    status: Order["status"],
    changedDaysAgo: number,
    over: Partial<Order> = {},
  ): Order => ({
    ...order({}),
    status,
    createdAt: ago(changedDaysAgo + 1),
    statusChangedAt: ago(changedDaysAgo),
    updatedAt: ago(changedDaysAgo),
    ...over,
  });

  describe("inactiveCustomers", () => {
    it("incluye a quien compró hace 60 días o más y no a quien compró hace menos", () => {
      const res = inactiveCustomers(
        [ana, luis],
        [
          o("delivered", INACTIVE_DAYS, { customerId: ana.id }),
          o("delivered", INACTIVE_DAYS - 1, { customerId: luis.id }),
        ],
        NOW,
      );
      expect(res.map((p) => p.name)).toEqual(["Ana Pérez"]);
      expect(res[0]).toMatchObject({
        customerId: ana.id,
        phone: ana.phone,
        days: INACTIVE_DAYS,
      });
    });

    it("cuenta la última compra, no la primera", () => {
      const res = inactiveCustomers(
        [ana],
        [
          o("delivered", 120, { customerId: ana.id }),
          o("delivered", 10, { customerId: ana.id }),
        ],
        NOW,
      );
      expect(res).toEqual([]);
    });

    it("nunca compró, o solo canceló: no aparece", () => {
      const res = inactiveCustomers(
        [ana, luis],
        [o("cancelled", 200, { customerId: ana.id })],
        NOW,
      );
      expect(res).toEqual([]);
    });

    it("con una consulta, cotización o apartado abierto no aparece", () => {
      for (const status of ["inquiry", "quoted", "reserved"] as const) {
        const res = inactiveCustomers(
          [ana],
          [
            o("delivered", 90, { customerId: ana.id }),
            o(status, 1, { customerId: ana.id }),
          ],
          NOW,
        );
        expect(res).toEqual([]);
      }
    });

    it("reconoce la compra por teléfono del contacto y ordena la más antigua primero", () => {
      const res = inactiveCustomers(
        [ana, luis],
        [
          o("delivered", 70, { customerId: luis.id }),
          o("delivered", 100, { contactPhone: ana.phone }),
        ],
        NOW,
      );
      expect(res.map((p) => p.name)).toEqual(["Ana Pérez", "Luis Gómez"]);
    });

    it("los días se pueden cambiar", () => {
      const orders = [o("delivered", 30, { customerId: ana.id })];
      expect(inactiveCustomers([ana], orders, NOW)).toHaveLength(0);
      expect(inactiveCustomers([ana], orders, NOW, 30)).toHaveLength(1);
    });
  });

  describe("staleQuotes", () => {
    it("incluye consultas y cotizaciones con 3 días o más sin movimiento", () => {
      const res = staleQuotes(
        [
          o("quoted", STALE_QUOTE_DAYS, { id: "q", customerId: ana.id }),
          o("inquiry", STALE_QUOTE_DAYS + 2, {
            id: "i",
            contactName: "Luz",
            contactPhone: "+50577000000",
          }),
          o("quoted", STALE_QUOTE_DAYS - 1, { customerId: luis.id }),
        ],
        [ana, luis],
        NOW,
      );
      expect(res.map((p) => p.orderId)).toEqual(["i", "q"]);
      expect(res[0]).toMatchObject({ name: "Luz", phone: "+50577000000" });
      expect(res[1]).toMatchObject({ name: "Ana Pérez", days: 3 });
    });

    it("una persona cuenta una vez, con su movimiento más reciente", () => {
      const res = staleQuotes(
        [
          o("quoted", 9, { id: "viejo", customerId: ana.id }),
          o("quoted", 5, { id: "nuevo", customerId: ana.id }),
        ],
        [ana],
        NOW,
      );
      expect(res).toHaveLength(1);
      expect(res[0]).toMatchObject({ orderId: "nuevo", days: 5 });
    });

    it("si su movimiento más reciente es reciente, no aparece aunque haya otro viejo", () => {
      const res = staleQuotes(
        [
          o("quoted", 9, { customerId: ana.id }),
          o("inquiry", 1, { customerId: ana.id }),
        ],
        [ana],
        NOW,
      );
      expect(res).toEqual([]);
    });

    it("si apartó o compró después, no aparece; si fue antes, sí", () => {
      for (const status of ["reserved", "delivered"] as const) {
        expect(
          staleQuotes(
            [
              o("quoted", 6, { customerId: ana.id }),
              o(status, 4, { customerId: ana.id }),
            ],
            [ana],
            NOW,
          ),
        ).toEqual([]);
        expect(
          staleQuotes(
            [
              o("quoted", 4, { customerId: ana.id }),
              o(status, 20, { customerId: ana.id }),
            ],
            [ana],
            NOW,
          ),
        ).toHaveLength(1);
      }
    });

    it("un pedido cancelado después no la saca de la lista", () => {
      const res = staleQuotes(
        [
          o("quoted", 6, { customerId: ana.id }),
          o("cancelled", 4, { customerId: ana.id }),
        ],
        [ana],
        NOW,
      );
      expect(res).toHaveLength(1);
    });

    it("sin teléfono ni cliente: cada pedido es una persona sin teléfono", () => {
      const res = staleQuotes([o("inquiry", 5), o("inquiry", 6)], [], NOW);
      expect(res).toHaveLength(2);
      expect(res.every((p) => p.phone === undefined)).toBe(true);
    });

    it("no muta las entradas", () => {
      const orders = [o("quoted", 5, { id: "b" }), o("quoted", 9, { id: "a" })];
      staleQuotes(orders, [], NOW);
      expect(orders.map((x) => x.id)).toEqual(["b", "a"]);
    });
  });
});
