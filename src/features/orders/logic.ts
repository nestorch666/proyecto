import { subtractFloor, sumCents } from "../../domain/money";
import type { Order, OrderItem, OrderStatus } from "../../domain/schemas";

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
