import { ORDER_STATUS_LABELS } from "../../domain/labels";
import { subtractFloor, sumCents } from "../../domain/money";
import { allowedTransitions } from "../../domain/orderStatus";
import type {
  Customer,
  Order,
  OrderItem,
  OrderStatus,
  StoreSettings,
} from "../../domain/schemas";
import { formatDate } from "../../lib/format";
import type { OrderMessageInput } from "../../lib/whatsapp";

/** Estados que tienen pestaña en el embudo (los cancelados quedan fuera). */
export const FUNNEL_STATUSES = [
  "inquiry",
  "quoted",
  "reserved",
  "delivered",
] as const;
export type FunnelStatus = (typeof FUNNEL_STATUSES)[number];

/** Valor de `?estado=` en la URL (español, sin acentos). */
export const STATUS_SLUGS: Record<FunnelStatus, string> = {
  inquiry: "pregunto",
  quoted: "cotizado",
  reserved: "apartado",
  delivered: "entregado",
};

export const DEFAULT_FUNNEL_STATUS: FunnelStatus = "inquiry";

/** Estado de `?estado=`; cualquier valor desconocido cae en la primera pestaña. */
export function statusFromParam(param: string | null): FunnelStatus {
  return (
    FUNNEL_STATUSES.find((s) => STATUS_SLUGS[s] === param) ??
    DEFAULT_FUNNEL_STATUS
  );
}

export type FunnelStats = {
  count: number;
  /** Suma de `total` (centavos). */
  total: number;
  /** Suma de `total − paidAmount` (centavos); relevante en apartados. */
  receivable: number;
};

export type Funnel = Record<FunnelStatus, FunnelStats>;

const isFunnelStatus = (s: OrderStatus): s is FunnelStatus =>
  (FUNNEL_STATUSES as readonly string[]).includes(s);

/** Más recientes primero (por fecha de creación); no muta la entrada. */
export function sortNewestFirst(orders: readonly Order[]): Order[] {
  return [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Pedidos por pestaña, cada lista del más reciente al más antiguo. */
export function groupByStatus(
  orders: readonly Order[],
): Record<FunnelStatus, Order[]> {
  const groups: Record<FunnelStatus, Order[]> = {
    inquiry: [],
    quoted: [],
    reserved: [],
    delivered: [],
  };
  for (const o of sortNewestFirst(orders)) {
    if (isFunnelStatus(o.status)) groups[o.status].push(o);
  }
  return groups;
}

/** Conteo, monto y por cobrar de cada estado del embudo. */
export function summarizeFunnel(orders: readonly Order[]): Funnel {
  const groups = groupByStatus(orders);
  const stats = (list: readonly Order[]): FunnelStats => ({
    count: list.length,
    total: sumCents(list.map((o) => o.total)),
    receivable: sumCents(list.map((o) => orderBalance(o))),
  });
  return {
    inquiry: stats(groups.inquiry),
    quoted: stats(groups.quoted),
    reserved: stats(groups.reserved),
    delivered: stats(groups.delivered),
  };
}

/** Saldo pendiente del pedido (nunca negativo). */
export function orderBalance(order: Pick<Order, "total" | "paidAmount">) {
  return subtractFloor(order.total, order.paidAmount);
}

/**
 * Prendas en una línea corta: "2× Camisa M, 1× Falda S +1 más".
 * Muestra hasta `max` líneas y cuenta el resto.
 */
export function summarizeItems(
  items: readonly Pick<OrderItem, "qty" | "snapshot">[],
  max = 2,
): string {
  const shown = items
    .slice(0, max)
    .map((i) => `${i.qty}× ${i.snapshot.productName} ${i.snapshot.size}`);
  const rest = items.length - shown.length;
  return rest > 0 ? `${shown.join(", ")} +${rest} más` : shown.join(", ");
}

/** Un apartado está vencido si su fecha límite ya pasó (no si vence hoy). */
export function isOverdue(
  dueDate: string | undefined,
  now: Date = new Date(),
): boolean {
  return dueDate !== undefined && new Date(dueDate).getTime() < now.getTime();
}

// ------------------------------------------------ 5.2 · detalle y transiciones

/** Tono del `Badge` de cada estado. */
export const ORDER_STATUS_TONE = {
  inquiry: "neutral",
  quoted: "info",
  reserved: "warning",
  delivered: "success",
  cancelled: "danger",
} as const satisfies Record<OrderStatus, string>;

/** Siguiente paso del embudo (el botón principal); los estados finales no tienen. */
export function nextStatus(from: OrderStatus): OrderStatus | undefined {
  const next: Partial<Record<OrderStatus, OrderStatus>> = {
    inquiry: "quoted",
    quoted: "reserved",
    reserved: "delivered",
  };
  return next[from];
}

/** Otros movimientos permitidos (saltos del embudo y cancelar), cancelar al final. */
export function otherTransitions(from: OrderStatus): OrderStatus[] {
  const main = nextStatus(from);
  return allowedTransitions(from)
    .filter((to) => to !== main)
    .sort((a, b) => Number(a === "cancelled") - Number(b === "cancelled"));
}

/** Fecha límite que fija el repositorio al apartar: ahora + días de apartado. */
export function reservationDueDate(now: Date, reservationDays: number): string {
  return new Date(
    now.getTime() + reservationDays * 24 * 60 * 60_000,
  ).toISOString();
}

export type TransitionCopy = {
  title: string;
  description: string;
  confirmLabel: string;
  /** Aviso adicional que no bloquea. */
  warning?: string;
  danger: boolean;
};

/** Textos de la confirmación, incluido el efecto en el stock. */
export function describeTransition(
  from: OrderStatus,
  to: OrderStatus,
  ctx: { reservationDays: number; now: Date; hasCustomer: boolean },
): TransitionCopy {
  const label = ORDER_STATUS_LABELS[to];
  const days = ctx.reservationDays;

  let description: string;
  if (to === "reserved") {
    const due = formatDate(reservationDueDate(ctx.now, days));
    description = `Se descontará del stock las prendas del pedido. Tendrá ${days} ${days === 1 ? "día" : "días"} para pagarse: vence el ${due}.`;
  } else if (to === "delivered") {
    description =
      from === "reserved"
        ? "Se marca como vendido. El stock ya estaba descontado, no cambia."
        : "Se marca como vendido y se descontará del stock las prendas del pedido.";
  } else if (to === "cancelled") {
    description =
      from === "reserved"
        ? "Se devolverá al stock las prendas del pedido."
        : "El pedido se cancela. El stock no cambia.";
  } else {
    description = `Se marca como ${label.toLowerCase()}. El stock no cambia.`;
  }

  return {
    title: to === "cancelled" ? "Cancelar pedido" : `Mover a ${label}`,
    description,
    confirmLabel:
      to === "cancelled" ? "Sí, cancelar pedido" : `Mover a ${label}`,
    warning:
      to === "reserved" && !ctx.hasCustomer
        ? "Este pedido no tiene cliente: no podrás escribirle ni cobrarle por WhatsApp."
        : undefined,
    danger: to === "cancelled",
  };
}

/** "Camisa (M, Azul): pediste 3 y quedan 1" para cada variante sin stock suficiente. */
export function describeOrderShortage(
  shortages: readonly {
    variantId: string;
    requested: number;
    available: number;
  }[],
  items: readonly Pick<OrderItem, "variantId" | "snapshot">[],
): string {
  const parts = shortages.map((s) => {
    const item = items.find((i) => i.variantId === s.variantId);
    const name = item
      ? `${item.snapshot.productName} (${item.snapshot.size}, ${item.snapshot.color})`
      : "Una prenda";
    return `${name}: pediste ${s.requested} y quedan ${s.available}`;
  });
  return `No hay stock suficiente. ${parts.join("; ")}.`;
}

/** Subtotal de las prendas (antes de descuento y delivery). */
export function itemsSubtotal(items: readonly OrderItem[]): number {
  return sumCents(items.map((i) => i.snapshot.unitPrice * i.qty));
}

/** Historial a partir de las dos fechas que guarda el pedido. */
export type HistoryEntry = { label: string; at: string };

export function statusHistory(
  order: Pick<Order, "status" | "createdAt" | "statusChangedAt">,
): HistoryEntry[] {
  const changed = order.statusChangedAt !== order.createdAt;
  if (!changed) {
    return [
      {
        label: `Creado como ${ORDER_STATUS_LABELS[order.status].toLowerCase()}`,
        at: order.createdAt,
      },
    ];
  }
  return [
    { label: "Pedido creado", at: order.createdAt },
    {
      label: `Pasó a ${ORDER_STATUS_LABELS[order.status].toLowerCase()}`,
      at: order.statusChangedAt,
    },
  ];
}

/** Entrada para `buildOrderMessage` a partir del pedido. */
export function toOrderMessageInput(
  order: Order,
  customer: Pick<Customer, "name"> | undefined,
  settings: Pick<StoreSettings, "storeName" | "currency" | "locale">,
): OrderMessageInput {
  return {
    orderNumber: order.number,
    status: order.status,
    storeName: settings.storeName,
    customerName: customer?.name,
    lines: order.items.map((i) => ({
      name: i.snapshot.productName,
      size: i.snapshot.size,
      color: i.snapshot.color,
      qty: i.qty,
      unitPrice: i.snapshot.unitPrice,
      lineTotal: i.snapshot.unitPrice * i.qty,
    })),
    deliveryFee: order.deliveryFee,
    discount: order.discount,
    total: order.total,
    paidAmount: order.paidAmount,
    dueDate: order.dueDate,
    currency: settings.currency,
    locale: settings.locale,
  };
}
