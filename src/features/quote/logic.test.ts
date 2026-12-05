import { beforeEach, describe, expect, it } from "vitest";
import type { Customer, Variant } from "../../domain/schemas";
import {
  addLine,
  availableVariantsByColor,
  buildDiscount,
  type DraftProduct,
  type DraftVariant,
  parseMoneyInput,
  qtyInDraft,
  summarizeDraft,
  toQuoteMessageInput,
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
