import { describe, expect, it } from "vitest";
import { dashboardFromRpc } from "./metricsMapper";

const base = {
  timezone: "America/Managua",
  today: "2026-12-08",
  salesToday: { count: 2, amount: 25000 },
  reservedCount: 3,
  reservedAmount: 90000,
  receivable: 40000,
  dueSoon: [],
  topSizes: { today: [], week: [] },
  lowStock: [],
};

describe("dashboardFromRpc", () => {
  it("convierte la respuesta de la RPC al modelo del panel", () => {
    const m = dashboardFromRpc({
      ...base,
      dueSoon: [
        {
          orderId: "o2",
          number: 12,
          customerId: null,
          dueDate: "2026-12-09T18:00:00+00:00",
          days: 1,
          balance: 5000,
        },
        {
          orderId: "o1",
          number: 7,
          customerId: "c1",
          dueDate: "2026-12-07T18:00:00+00:00",
          days: -1,
          balance: 700,
        },
      ],
    });
    expect(m.salesToday).toEqual({ count: 2, amount: 25000 });
    expect(m.reservedCount).toBe(3);
    // más urgente (vencido) primero; número "#0007"; null → ausente
    expect(m.dueSoon.map((d) => d.number)).toEqual(["#0007", "#0012"]);
    expect(m.dueSoon[0]?.customerId).toBe("c1");
    expect(m.dueSoon[1]?.customerId).toBeUndefined();
  });

  it("tallas: más consultadas primero, empate por talla y tope de 5", () => {
    const sizes = [
      { size: "XL", count: 2 },
      { size: "M", count: 5 },
      { size: "S", count: 2 },
      { size: "30", count: 2 },
      { size: "L", count: 1 },
      { size: "XS", count: 1 },
      { size: "32", count: 1 },
    ];
    const m = dashboardFromRpc({
      ...base,
      topSizes: { today: sizes, week: sizes },
    });
    expect(m.topSizes.week.map((s) => s.size)).toEqual([
      "M",
      "30",
      "S",
      "XL",
      "32",
    ]);
    expect(m.topSizes.today).toHaveLength(5);
  });

  it("stock bajo: las más escasas primero, luego nombre y talla", () => {
    const v = (id: string, name: string, size: string, stock: number) => ({
      variantId: id,
      productId: `p-${name}`,
      productName: name,
      size,
      color: "Azul",
      stock,
    });
    const m = dashboardFromRpc({
      ...base,
      lowStock: [
        v("1", "Falda", "M", 2),
        v("2", "Camisa", "L", 1),
        v("3", "Camisa", "M", 1),
        v("4", "Zapato", "40", 0),
      ],
    });
    expect(m.lowStock.map((x) => x.variantId)).toEqual(["4", "2", "3", "1"]);
  });

  it("rechaza respuestas mal formadas (zod)", () => {
    expect(() => dashboardFromRpc(null)).toThrow();
    expect(() =>
      dashboardFromRpc({ ...base, salesToday: { count: 1.5, amount: 0 } }),
    ).toThrow();
    expect(() =>
      dashboardFromRpc({ ...base, reservedAmount: "100" }),
    ).toThrow();
    expect(() =>
      dashboardFromRpc({
        ...base,
        dueSoon: [
          {
            orderId: "o",
            number: 0,
            customerId: null,
            dueDate: "x",
            days: 1,
            balance: 0,
          },
        ],
      }),
    ).toThrow();
  });
});
