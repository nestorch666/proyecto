import type { CreateOrderInput, ProductWithVariants } from "../../data";
import { toCents } from "../../domain/money";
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
  Order,
  OrderChannel,
  Product,
  StoreSettings,
  Variant,
} from "../../domain/schemas";
import type { QuoteMessageInput } from "../../lib/whatsapp";
import { compareSizes } from "../catalog/logic";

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

/** Consulta o cotización existente que este borrador va a actualizar (5.4). */
export type DraftSource = { id: string; number: string };

export type QuoteDraft = {
  customer: Customer | null;
  source?: DraftSource;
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
  source: undefined,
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

// ---------------------------------------------------------------- 4.2 · UI

export type ColorGroup = { color: string; variants: Variant[] };

/**
 * Variantes con stock agrupadas por color (colores en orden alfabético y tallas
 * en orden natural). Las agotadas no se incluyen al cotizar; al registrar una consulta
 * sí (`includeOutOfStock`), porque preguntar por lo que no hay es justo lo que se anota.
 */
export function availableVariantsByColor(
  variants: readonly Variant[],
  includeOutOfStock = false,
): ColorGroup[] {
  const groups = new Map<string, Variant[]>();
  for (const v of variants) {
    if (v.stock < 1 && !includeOutOfStock) continue;
    groups.set(v.color, [...(groups.get(v.color) ?? []), v]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "es"))
    .map(([color, list]) => ({
      color,
      variants: [...list].sort((a, b) => compareSizes(a.size, b.size)),
    }));
}

/** Unidades de una variante ya presentes en el borrador. */
export function qtyInDraft(
  lines: readonly DraftLine[],
  variantId: string,
): number {
  return lines.find((l) => l.variant.id === variantId)?.qty ?? 0;
}

/**
 * Texto de un campo de monto (ej. "12,50") a centavos. Vacío o inválido → 0;
 * nunca negativo.
 */
export function parseMoneyInput(text: string): number {
  if (text.trim() === "") return 0;
  try {
    return Math.max(0, toCents(text));
  } catch {
    return 0;
  }
}

/** Valor del campo de descuento (monto o %) a `DiscountInput`; 0 → sin descuento. */
export function buildDiscount(
  type: DiscountInput["type"],
  text: string,
): DiscountInput | undefined {
  if (type === "percent") {
    const n = Number(text.trim().replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return { type, value: Math.min(100, n) };
  }
  const cents = parseMoneyInput(text);
  return cents > 0 ? { type, value: cents } : undefined;
}

/** Entrada para `buildQuoteMessage` a partir del borrador ya calculado. */
export function toQuoteMessageInput(
  summary: QuoteSummary,
  customer: Pick<Customer, "name"> | null,
  settings: Pick<
    StoreSettings,
    "whatsappTemplate" | "storeName" | "currency" | "locale" | "reservationDays"
  > &
    Partial<Pick<StoreSettings, "paymentInfo">>,
): QuoteMessageInput {
  return {
    template: settings.whatsappTemplate,
    storeName: settings.storeName,
    customerName: customer?.name,
    lines: summary.lines.map((l) => ({
      name: l.product.name,
      size: l.variant.size,
      color: l.variant.color,
      qty: l.qty,
      unitPrice: l.unitPrice,
      lineTotal: l.lineTotal,
    })),
    deliveryFee: summary.pricing.deliveryFee,
    discount: summary.pricing.discount,
    total: summary.pricing.total,
    currency: settings.currency,
    locale: settings.locale,
    reservationDays: settings.reservationDays,
    paymentInfo: settings.paymentInfo,
  };
}

// ------------------------------------------------- 4.4 · guardar como pedido

export type SaveMode = "quoted" | "reserved" | "delivered";

/** Fecha local `YYYY-MM-DD` (el formato del `<input type="date">`). */
export function toDateInput(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** Fecha límite por defecto: hoy + días de apartado de la tienda. */
export function defaultDueDate(now: Date, reservationDays: number): string {
  const d = new Date(now);
  d.setDate(d.getDate() + reservationDays);
  return toDateInput(d);
}

/** `YYYY-MM-DD` (local) a ISO, al final de ese día. */
export function dueDateToISO(dateInput: string): string {
  const [y, m, d] = dateInput.split("-").map(Number);
  return new Date(y, m - 1, d, 23, 59, 59).toISOString();
}

export type ReservationCheck = {
  /** Abono en centavos (0 si no hay). */
  deposit: number;
  depositError?: string;
  dueDateError?: string;
};

/** Valida el abono inicial (opcional, ≤ total) y la fecha límite (no pasada). */
export function validateReservation(input: {
  total: number;
  depositText: string;
  dueDate: string;
  now: Date;
}): ReservationCheck {
  const deposit = parseMoneyInput(input.depositText);
  const result: ReservationCheck = { deposit };
  if (input.depositText.trim() !== "" && deposit === 0) {
    result.depositError = "Escribe un monto válido o déjalo vacío";
  } else if (deposit > input.total) {
    result.depositError = "El abono no puede superar el total";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) {
    result.dueDateError = "Elige la fecha límite";
  } else if (input.dueDate < toDateInput(input.now)) {
    result.dueDateError = "La fecha no puede ser anterior a hoy";
  }
  return result;
}

/** Borrador → entrada del repositorio (el repo recalcula precios con las mismas reglas). */
export function toCreateOrderInput(
  draft: Pick<
    QuoteDraft,
    "customer" | "lines" | "deliveryFee" | "discount" | "channel"
  >,
  mode: SaveMode,
  extra: Pick<CreateOrderInput, "dueDate" | "initialPayment"> = {},
): CreateOrderInput {
  return {
    customerId: draft.customer?.id,
    channel: draft.channel,
    items: draft.lines.map((l) => ({ variantId: l.variant.id, qty: l.qty })),
    deliveryFee: draft.deliveryFee,
    discount: draft.discount,
    status: mode,
    ...extra,
  };
}

/** "Camisa (M, Azul): pediste 3 y quedan 1" para cada variante sin stock suficiente. */
export function describeStockShortage(
  shortages: readonly {
    variantId: string;
    requested: number;
    available: number;
  }[],
  lines: readonly DraftLine[],
): string {
  const parts = shortages.map((s) => {
    const line = lines.find((l) => l.variant.id === s.variantId);
    const name = line
      ? `${line.product.name} (${line.variant.size}, ${line.variant.color})`
      : "Una prenda";
    return `${name}: pediste ${s.requested} y quedan ${s.available}`;
  });
  return `No hay stock suficiente. ${parts.join("; ")}.`;
}

// ------------------------------------------- 5.4 · de consulta a cotización

/**
 * Borrador precargado desde una consulta: mismo cliente, canal y prendas, y el pedido
 * queda como `source` para que al guardar se actualice (no se duplique). Una prenda
 * agotada no se puede cotizar: se omite (o se reduce a lo disponible) y se avisa.
 */
export function draftFromOrder(
  order: Pick<Order, "id" | "number" | "channel" | "items">,
  customer: Customer | null,
  products: readonly ProductWithVariants[],
  defaultDeliveryFee = 0,
): { draft: QuoteDraft; skipped: string[] } {
  let lines: DraftLine[] = [];
  const skipped: string[] = [];

  for (const item of order.items) {
    const label = `${item.snapshot.productName} (${item.snapshot.size}, ${item.snapshot.color})`;
    const found = products
      .map((p) => ({
        product: p.product,
        variant: p.variants.find((v) => v.id === item.variantId),
      }))
      .find((x) => x.variant !== undefined);
    const variant = found?.variant;
    if (!found || !variant || variant.stock < 1) {
      skipped.push(`${label}: sin stock`);
      continue;
    }
    const qty = Math.min(item.qty, variant.stock);
    const res = addLine(lines, found.product, variant, qty);
    if (!res.ok) {
      skipped.push(`${label}: sin stock`);
      continue;
    }
    lines = res.lines;
    if (qty < item.qty) skipped.push(`${label}: pidió ${item.qty}, hay ${qty}`);
  }

  return {
    draft: {
      ...EMPTY_DRAFT,
      customer,
      lines,
      deliveryFee: defaultDeliveryFee,
      channel: order.channel,
      source: { id: order.id, number: order.number },
    },
    skipped,
  };
}
