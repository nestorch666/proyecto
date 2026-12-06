import { beforeEach, describe, expect, it } from "vitest";
import type { Customer, Variant } from "../../domain/schemas";
import {
  addLine,
  availableVariantsByColor,
  buildDiscount,
  type DraftProduct,
  type DraftVariant,
  defaultDueDate,
  describeStockShortage,
  draftFromOrder,
  dueDateToISO,
  parseMoneyInput,
  qtyInDraft,
  summarizeDraft,
  toCreateOrderInput,
  toQuoteMessageInput,
  validateReservation,
} from "./logic";
import { useQuoteStore } from "./store";

const jean: DraftProduct = {
  id: "p1",
  name: "Jean",
  price: 10000,
  wholesalePrice: 7000,
};
const v = (
  id: string,
  stock: number,
  priceOverride?: number,
): DraftVariant => ({
  id,
  size: "M",
  color: "Azul",
  stock,
  priceOverride,
});
const customer = (tags: string[]): Customer => ({
  id: "c1",
  name: "Ana",
  phone: "+50588881234",
  tags,
  createdAt: "2026-01-01T00:00:00.000Z",
});

describe("addLine", () => {
  it("agregar la misma variante suma la cantidad", () => {
    const a = addLine([], jean, v("v1", 5));
    const b = addLine(a.lines, jean, v("v1", 5), 2);
    expect(b.ok).toBe(true);
    expect(b.lines).toHaveLength(1);
    expect(b.lines[0]?.qty).toBe(3);
  });

  it("no permite superar el stock", () => {
    const a = addLine([], jean, v("v1", 2), 2);
    const b = addLine(a.lines, jean, v("v1", 2));
    expect(b.ok).toBe(false);
    expect(b.lines[0]?.qty).toBe(2);
    expect(addLine([], jean, v("v0", 0)).ok).toBe(false);
  });
});

describe("summarizeDraft (delega en domain/pricing)", () => {
  const base = { deliveryFee: 0, discount: undefined };

  it("minorista con pocas prendas: precio base", () => {
    const lines = addLine([], jean, v("v1", 9), 2).lines;
    const s = summarizeDraft({
      ...base,
      customer: customer(["minorista"]),
      lines,
    });
    expect(s.wholesale).toBe(false);
    expect(s.pricing.subtotal).toBe(20000);
  });

  it("regla mixta: ≥ 3 prendas activa mayorista aunque no tenga la etiqueta", () => {
    const lines = addLine([], jean, v("v1", 9), 3).lines;
    const s = summarizeDraft({ ...base, customer: null, lines });
    expect(s.wholesale).toBe(true);
    expect(s.pricing.subtotal).toBe(21000);
  });

  it("etiqueta mayorista aplica con 1 prenda; cambiar de cliente recalcula", () => {
    const lines = addLine([], jean, v("v1", 9)).lines;
    const mayor = summarizeDraft({
      ...base,
      customer: customer(["mayorista"]),
      lines,
    });
    expect(mayor.pricing.subtotal).toBe(7000);
    const retail = summarizeDraft({ ...base, customer: customer([]), lines });
    expect(retail.pricing.subtotal).toBe(10000);
  });

  it("priceOverride gana sobre mayorista", () => {
    const lines = addLine([], jean, v("v1", 9, 5000)).lines;
    const s = summarizeDraft({
      ...base,
      customer: customer(["mayorista"]),
      lines,
    });
    expect(s.lines[0]?.unitPrice).toBe(5000);
  });

  it("total = subtotal − descuento + delivery", () => {
    const lines = addLine([], jean, v("v1", 9), 2).lines;
    const s = summarizeDraft({
      customer: null,
      lines,
      deliveryFee: 1500,
      discount: { type: "amount", value: 2000 },
    });
    expect(s.pricing.total).toBe(20000 - 2000 + 1500);
  });
});

describe("useQuoteStore", () => {
  beforeEach(() => useQuoteStore.getState().reset());

  it("startWithCustomer y startWithItem arman borradores limpios", () => {
    const st = useQuoteStore.getState();
    st.addItem(jean, v("v1", 5));
    st.startWithCustomer(customer(["mayorista"]), 1200);
    expect(useQuoteStore.getState().lines).toHaveLength(0);
    expect(useQuoteStore.getState().customer?.id).toBe("c1");
    expect(useQuoteStore.getState().deliveryFee).toBe(1200);

    expect(useQuoteStore.getState().startWithItem(jean, v("v2", 3))).toBe(true);
    expect(useQuoteStore.getState().customer).toBeNull();
    expect(useQuoteStore.getState().lines[0]?.qty).toBe(1);
  });

  it("setQty acota al stock y quita con 0", () => {
    const st = useQuoteStore.getState();
    st.addItem(jean, v("v1", 3));
    st.setQty("v1", 10);
    expect(useQuoteStore.getState().lines[0]?.qty).toBe(3);
    st.setQty("v1", 0);
    expect(useQuoteStore.getState().lines).toHaveLength(0);
  });
});

describe("4.2 · helpers de la pantalla", () => {
  const variant = (
    id: string,
    size: string,
    color: string,
    stock: number,
  ): Variant => ({ id, productId: "p1", size, color, stock });

  it("availableVariantsByColor omite agotadas y ordena colores y tallas", () => {
    const groups = availableVariantsByColor([
      variant("1", "L", "Negro", 2),
      variant("2", "S", "Negro", 1),
      variant("3", "M", "Negro", 0),
      variant("4", "M", "Azul", 3),
      variant("5", "S", "Rojo", 0),
    ]);
    expect(groups.map((g) => g.color)).toEqual(["Azul", "Negro"]);
    expect(groups[1].variants.map((x) => x.size)).toEqual(["S", "L"]);
  });

  it("qtyInDraft devuelve 0 si la variante no está", () => {
    const lines = addLine([], jean, v("v1", 5), 2).lines;
    expect(qtyInDraft(lines, "v1")).toBe(2);
    expect(qtyInDraft(lines, "otra")).toBe(0);
  });

  it("parseMoneyInput acepta coma, vacío e inválidos sin negativos", () => {
    expect(parseMoneyInput("12,50")).toBe(1250);
    expect(parseMoneyInput("")).toBe(0);
    expect(parseMoneyInput("abc")).toBe(0);
    expect(parseMoneyInput("-5")).toBe(0);
  });

  it("buildDiscount: monto en centavos, % acotado a 100 y 0 = sin descuento", () => {
    expect(buildDiscount("amount", "5")).toEqual({
      type: "amount",
      value: 500,
    });
    expect(buildDiscount("percent", "10")).toEqual({
      type: "percent",
      value: 10,
    });
    expect(buildDiscount("percent", "150")).toEqual({
      type: "percent",
      value: 100,
    });
    expect(buildDiscount("amount", "0")).toBeUndefined();
    expect(buildDiscount("percent", "")).toBeUndefined();
  });
});

describe("4.3 · toQuoteMessageInput", () => {
  it("mapea líneas con precio mayorista, delivery, descuento y total del borrador", () => {
    const lines = addLine([], jean, v("v1", 5), 3).lines;
    const summary = summarizeDraft({
      customer: null,
      lines,
      deliveryFee: 500,
      discount: { type: "amount", value: 1000 },
    });
    const input = toQuoteMessageInput(
      summary,
      { name: "Ana Pérez" },
      {
        whatsappTemplate: "{items}",
        storeName: "Tienda",
        currency: "USD",
        locale: "es",
        reservationDays: 7,
      },
    );
    expect(input.customerName).toBe("Ana Pérez");
    expect(input.lines).toEqual([
      {
        name: "Jean",
        size: "M",
        color: "Azul",
        qty: 3,
        unitPrice: 7000,
        lineTotal: 21000,
      },
    ]);
    expect(input.deliveryFee).toBe(500);
    expect(input.discount).toBe(1000);
    expect(input.total).toBe(20500);
  });
});

describe("4.4 · guardar como pedido", () => {
  const NOW = new Date(2026, 11, 5, 10, 0, 0); // 5 dic 2026, hora local

  it("defaultDueDate suma los días de apartado (local, YYYY-MM-DD)", () => {
    expect(defaultDueDate(NOW, 7)).toBe("2026-12-12");
    expect(defaultDueDate(new Date(2026, 11, 28), 7)).toBe("2027-01-04");
  });

  it("dueDateToISO es el final de ese día local", () => {
    const d = new Date(dueDateToISO("2026-12-12"));
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([
      2026, 11, 12, 23,
    ]);
  });

  it("validateReservation: abono opcional, ≤ total; fecha no pasada", () => {
    const ok = validateReservation({
      total: 10000,
      depositText: "",
      dueDate: "2026-12-05",
      now: NOW,
    });
    expect(ok).toEqual({ deposit: 0 });
    expect(
      validateReservation({
        total: 10000,
        depositText: "30,50",
        dueDate: "2026-12-06",
        now: NOW,
      }),
    ).toEqual({ deposit: 3050 });
    expect(
      validateReservation({
        total: 10000,
        depositText: "100",
        dueDate: "2026-12-06",
        now: NOW,
      }).deposit,
    ).toBe(10000); // igual al total es válido
    expect(
      validateReservation({
        total: 10000,
        depositText: "100,01",
        dueDate: "2026-12-06",
        now: NOW,
      }).depositError,
    ).toMatch(/superar/);
    expect(
      validateReservation({
        total: 10000,
        depositText: "abc",
        dueDate: "2026-12-06",
        now: NOW,
      }).depositError,
    ).toBeDefined();
    expect(
      validateReservation({
        total: 10000,
        depositText: "",
        dueDate: "2026-12-04",
        now: NOW,
      }).dueDateError,
    ).toMatch(/anterior/);
    expect(
      validateReservation({
        total: 10000,
        depositText: "",
        dueDate: "",
        now: NOW,
      }).dueDateError,
    ).toBeDefined();
  });

  it("toCreateOrderInput mapea cliente, ítems, delivery, descuento y modo", () => {
    const lines = addLine([], jean, v("v1", 5), 2).lines;
    const input = toCreateOrderInput(
      {
        customer: customer([]),
        lines,
        deliveryFee: 500,
        discount: { type: "percent", value: 10 },
        channel: "instagram",
      },
      "reserved",
      {
        dueDate: "2026-12-12T23:59:59.000Z",
        initialPayment: { amount: 100, method: "efectivo" },
      },
    );
    expect(input).toEqual({
      customerId: "c1",
      channel: "instagram",
      items: [{ variantId: "v1", qty: 2 }],
      deliveryFee: 500,
      discount: { type: "percent", value: 10 },
      status: "reserved",
      dueDate: "2026-12-12T23:59:59.000Z",
      initialPayment: { amount: 100, method: "efectivo" },
    });
    expect(
      toCreateOrderInput(
        { customer: null, lines, deliveryFee: 0, channel: "whatsapp" },
        "quoted",
      ).customerId,
    ).toBeUndefined();
  });

  it("describeStockShortage nombra prenda, talla y color", () => {
    const lines = addLine([], jean, v("v1", 5), 3).lines;
    const msg = describeStockShortage(
      [{ variantId: "v1", requested: 3, available: 1 }],
      lines,
    );
    expect(msg).toBe(
      "No hay stock suficiente. Jean (M, Azul): pediste 3 y quedan 1.",
    );
    expect(
      describeStockShortage(
        [{ variantId: "zz", requested: 1, available: 0 }],
        lines,
      ),
    ).toContain("Una prenda");
  });
});

describe("5.4 · draftFromOrder", () => {
  const prod = (stocks: Record<string, number>) =>
    [
      {
        product: { ...jean, category: "Jeans", active: true, createdAt: "x" },
        variants: Object.entries(stocks).map(([id, stock]) => ({
          id,
          productId: "p1",
          size: "M",
          color: "Azul",
          stock,
        })),
      },
    ] as never;
  const item = (variantId: string, qty: number) => ({
    variantId,
    qty,
    snapshot: {
      productName: "Jean",
      size: "M",
      color: "Azul",
      unitPrice: 10000,
    },
  });
  const order = (items: ReturnType<typeof item>[]) => ({
    id: "o1",
    number: "#0021",
    channel: "instagram" as const,
    items,
  });

  it("precarga cliente, canal, prendas y deja la consulta como source", () => {
    const { draft, skipped } = draftFromOrder(
      order([item("a", 2)]),
      customer([]),
      prod({ a: 5 }),
      6000,
    );
    expect(skipped).toEqual([]);
    expect(draft.customer?.id).toBe("c1");
    expect(draft.channel).toBe("instagram");
    expect(draft.deliveryFee).toBe(6000);
    expect(draft.source).toEqual({ id: "o1", number: "#0021" });
    expect(draft.lines.map((l) => [l.variant.id, l.qty])).toEqual([["a", 2]]);
  });

  it("omite lo agotado y reduce a lo disponible, avisando de cada caso", () => {
    const { draft, skipped } = draftFromOrder(
      order([
        item("agotada", 1),
        item("pocas", 3),
        item("ok", 1),
        item("fantasma", 1),
      ]),
      null,
      prod({ agotada: 0, pocas: 2, ok: 4 }),
    );
    expect(draft.lines.map((l) => [l.variant.id, l.qty])).toEqual([
      ["pocas", 2],
      ["ok", 1],
    ]);
    expect(skipped).toEqual([
      "Jean (M, Azul): sin stock",
      "Jean (M, Azul): solo 2 disponibles",
      "Jean (M, Azul): sin stock",
    ]);
    expect(draft.customer).toBeNull();
  });

  it("una consulta de una prenda agotada da un borrador vacío con source", () => {
    const { draft } = draftFromOrder(
      order([item("a", 1)]),
      null,
      prod({ a: 0 }),
    );
    expect(draft.lines).toEqual([]);
    expect(draft.source?.number).toBe("#0021");
  });

  it("reset del store limpia el source", () => {
    const { draft } = draftFromOrder(
      order([item("a", 1)]),
      null,
      prod({ a: 3 }),
    );
    useQuoteStore.getState().startWithDraft(draft);
    expect(useQuoteStore.getState().source?.id).toBe("o1");
    useQuoteStore.getState().reset();
    expect(useQuoteStore.getState().source).toBeUndefined();
  });
});
