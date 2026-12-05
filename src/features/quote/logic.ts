import {
  computePricing,
  DEFAULT_PRICING_RULES,
  type DiscountInput,
  isWholesaleApplicable,
  type PricingResult,
  type PricingRules,
  totalQty,
  unitPrice,
} from "../../domain/pricing";
import type {
  Customer,
  OrderChannel,
  Product,
  Variant,
} from "../../domain/schemas";

/** Datos mínimos de la prenda para cotizar (copia al momento de agregarla). */
export type DraftProduct = Pick<
  Product,
  "id" | "name" | "price" | "wholesalePrice"
>;
export type DraftVariant = Pick<
  Variant,
  "id" | "size" | "color" | "stock" | "priceOverride"
>;

export type DraftLine = {
  product: DraftProduct;
  variant: DraftVariant;
  qty: number;
};

export type QuoteDraft = {
  customer: Customer | null;
  lines: DraftLine[];
  deliveryFee: number;
  discount?: DiscountInput;
  channel: OrderChannel;
};

export type PricedLine = DraftLine & { unitPrice: number; lineTotal: number };

export type QuoteSummary = {
  lines: PricedLine[];
  qty: number;
  /** Si se aplicó precio mayorista (por etiqueta del cliente o por cantidad). */
  wholesale: boolean;
  pricing: PricingResult;
};

export const EMPTY_DRAFT: QuoteDraft = {
  customer: null,
  lines: [],
  deliveryFee: 0,
  discount: undefined,
  channel: "whatsapp",
};

/**
 * Suma `qty` a la línea de esa variante (o la crea). No permite superar el stock:
 * si no alcanza devuelve las líneas sin cambios y `ok: false`.
 */
export function addLine(
  lines: readonly DraftLine[],
  product: DraftProduct,
  variant: DraftVariant,
  qty = 1,
): { lines: DraftLine[]; ok: boolean } {
  const current = lines.find((l) => l.variant.id === variant.id);
  const next = (current?.qty ?? 0) + qty;
  if (qty < 1 || next > variant.stock) return { lines: [...lines], ok: false };
  if (!current)
    return { lines: [...lines, { product, variant, qty: next }], ok: true };
  return {
    lines: lines.map((l) =>
      l.variant.id === variant.id ? { ...l, qty: next } : l,
    ),
    ok: true,
  };
}

/** Fija la cantidad (acotada al stock); `qty < 1` quita la línea. */
export function setLineQty(
  lines: readonly DraftLine[],
  variantId: string,
  qty: number,
): DraftLine[] {
  if (qty < 1) return lines.filter((l) => l.variant.id !== variantId);
  return lines.map((l) =>
    l.variant.id === variantId
      ? { ...l, qty: Math.min(qty, l.variant.stock) }
      : l,
  );
}

/**
 * Precios y totales del borrador. Toda la regla mayorista (etiqueta del cliente
 * o ≥ N prendas) y el cálculo de totales viven en `domain/pricing`.
 */
export function summarizeDraft(
  draft: Pick<QuoteDraft, "customer" | "lines" | "deliveryFee" | "discount">,
  rules: PricingRules = DEFAULT_PRICING_RULES,
): QuoteSummary {
  const qty = totalQty(draft.lines);
  const wholesale = isWholesaleApplicable(qty, draft.customer, rules);
  const lines = draft.lines.map((l) => {
    const price = unitPrice(l.product, l.variant, wholesale);
    return { ...l, unitPrice: price, lineTotal: price * l.qty };
  });
  const pricing = computePricing({
    lines,
    deliveryFee: draft.deliveryFee,
    discount: draft.discount,
  });
  return { lines, qty, wholesale, pricing };
}
