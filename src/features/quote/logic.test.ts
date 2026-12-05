import { beforeEach, describe, expect, it } from "vitest";
import type { Customer } from "../../domain/schemas";
import {
  addLine,
  type DraftProduct,
  type DraftVariant,
  summarizeDraft,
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
