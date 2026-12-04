import type { OrderStatus } from "./schemas";

/** Transiciones permitidas del embudo. */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  inquiry: ["quoted", "reserved", "delivered", "cancelled"],
  quoted: ["reserved", "delivered", "cancelled"],
  reserved: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

export function isFinalStatus(status: OrderStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

export function allowedTransitions(from: OrderStatus): readonly OrderStatus[] {
  return TRANSITIONS[from];
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export type StockLine = { variantId: string; qty: number };

export type StockEffect = {
  /** Por variante: negativo descuenta, positivo devuelve. */
  deltas: { variantId: string; delta: number }[];
};

export type TransitionError =
  | { code: "invalid_transition"; from: OrderStatus; to: OrderStatus }
  | {
      code: "insufficient_stock";
      shortages: {
        variantId: string;
        requested: number;
        available: number;
      }[];
    };

export type TransitionResult =
  | { ok: true; effect: StockEffect }
  | { ok: false; error: TransitionError };

/** Agrupa líneas por variante (una variante puede repetirse). */
function groupByVariant(items: readonly StockLine[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const i of items) {
    map.set(i.variantId, (map.get(i.variantId) ?? 0) + i.qty);
  }
  return map;
}

/**
 * Valida la transición y calcula el efecto en stock.
 * - → reserved: descuenta (falla con `insufficient_stock` si no alcanza).
 * - reserved → cancelled: devuelve.
 * - reserved → delivered: sin cambio (ya descontado).
 * - inquiry/quoted → delivered: descuenta en ese momento.
 * - inquiry/quoted → cancelled / inquiry → quoted: sin cambio.
 */
export function planTransition(
  from: OrderStatus,
  to: OrderStatus,
  items: readonly StockLine[],
  stockByVariant: Readonly<Record<string, number>>,
): TransitionResult {
  if (!canTransition(from, to)) {
    return { ok: false, error: { code: "invalid_transition", from, to } };
  }

  const grouped = groupByVariant(items);
  const deducts =
    to === "reserved" || (to === "delivered" && from !== "reserved");
  const restores = from === "reserved" && to === "cancelled";

  if (deducts) {
    const shortages = [...grouped]
      .map(([variantId, requested]) => ({
        variantId,
        requested,
        available: stockByVariant[variantId] ?? 0,
      }))
      .filter((s) => s.available < s.requested);
    if (shortages.length > 0) {
      return { ok: false, error: { code: "insufficient_stock", shortages } };
    }
    return {
      ok: true,
      effect: {
        deltas: [...grouped].map(([variantId, qty]) => ({
          variantId,
          delta: -qty,
        })),
      },
    };
  }

  if (restores) {
    return {
      ok: true,
      effect: {
        deltas: [...grouped].map(([variantId, qty]) => ({
          variantId,
          delta: qty,
        })),
      },
    };
  }

  return { ok: true, effect: { deltas: [] } };
}
