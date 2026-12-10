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
import { describeQuantity } from "../publicCatalog/logic";
import { parseMoneyInput } from "../quote/logic";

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

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/**
 * Días de calendario (zona del dispositivo) entre hoy y la fecha límite:
 * 0 = vence hoy, negativo = ya venció. Se compara por día, no por hora.
 */
export function daysUntilDue(dueDate: string, now: Date = new Date()): number {
  return Math.round(
    (startOfDay(new Date(dueDate)) - startOfDay(now)) / 86_400_000,
  );
}

/** Vencido = su día límite ya pasó (el mismo día todavía está vigente). */
export function isOverdue(
  dueDate: string | undefined,
  now: Date = new Date(),
): boolean {
  return dueDate !== undefined && daysUntilDue(dueDate, now) < 0;
}

export type DueState = {
  days: number;
  overdue: boolean;
  /** "Vence hoy", "Vence mañana", "Vence en 5 días", "Vencido hace 2 días". */
  label: string;
  tone: "danger" | "warning" | "neutral";
};

const plural = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

/** Estado de vencimiento de un apartado; `undefined` si no tiene fecha límite. */
export function dueState(
  dueDate: string | undefined,
  now: Date = new Date(),
): DueState | undefined {
  if (dueDate === undefined) return undefined;
  const days = daysUntilDue(dueDate, now);
  if (days < 0) {
    return {
      days,
      overdue: true,
      label: `Vencido hace ${plural(-days)}`,
      tone: "danger",
    };
  }
  if (days === 0)
    return { days, overdue: false, label: "Vence hoy", tone: "warning" };
  if (days === 1)
    return { days, overdue: false, label: "Vence mañana", tone: "warning" };
  return {
    days,
    overdue: false,
    label: `Vence en ${plural(days)}`,
    tone: days <= 2 ? "warning" : "neutral",
  };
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
  settings: Pick<StoreSettings, "storeName" | "currency" | "locale"> &
    Partial<Pick<StoreSettings, "paymentInfo">>,
): OrderMessageInput {
  return {
    orderNumber: order.number,
    status: order.status,
    storeName: settings.storeName,
    // Solicitud del catálogo sin cliente guardado: se saluda con el nombre del contacto.
    customerName: customer?.name ?? order.contactName,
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
    paymentInfo: settings.paymentInfo,
    currency: settings.currency,
    locale: settings.locale,
  };
}

// ------------------------------------------------ 5.3 · abonos y seguimiento

/** Solo un apartado con saldo recibe abonos (entregado ya está pagado; cancelado no cobra). */
export function canReceivePayment(
  order: Pick<Order, "status" | "total" | "paidAmount">,
): boolean {
  return order.status === "reserved" && orderBalance(order) > 0;
}

/** Apartado pagado por completo: toca sugerir "Marcar como entregado". */
export function isFullyPaidReservation(
  order: Pick<Order, "status" | "total" | "paidAmount">,
): boolean {
  return order.status === "reserved" && orderBalance(order) === 0;
}

/** El recordatorio necesita saldo por cobrar y a quién escribirle. */
export function canRemindPayment(
  order: Pick<Order, "status" | "total" | "paidAmount">,
  hasCustomer: boolean,
): boolean {
  return hasCustomer && canReceivePayment(order);
}

export type PaymentCheck = {
  /** Monto en centavos (0 si el texto no es válido). */
  amount: number;
  error?: string;
};

/** Valida el abono: mayor a 0 y sin superar el saldo pendiente. */
export function validatePayment(
  amountText: string,
  balance: number,
): PaymentCheck {
  const amount = parseMoneyInput(amountText);
  if (balance <= 0) return { amount, error: "Este pedido ya está pagado" };
  if (amount <= 0) return { amount, error: "Escribe un monto mayor a 0" };
  if (amount > balance) {
    return { amount, error: "El abono no puede superar el saldo" };
  }
  return { amount };
}

/** Centavos a texto de campo numérico ("640" → "6.4"). */
export function centsToInput(cents: number): string {
  return cents > 0 ? String(cents / 100) : "";
}

// ------------------------------------------- 9.4a · solicitudes del catálogo

/** Solicitud del catálogo que nadie de la tienda ha abierto todavía. */
export function isNewCatalogRequest(
  order: Pick<Order, "channel" | "status" | "seenAt">,
): boolean {
  return (
    order.channel === "catalogo" && order.status === "inquiry" && !order.seenAt
  );
}

/** Solicitudes nuevas del catálogo, las más recientes primero. */
export function newCatalogRequests(orders: readonly Order[]): Order[] {
  return sortNewestFirst(orders.filter(isNewCatalogRequest));
}

/** Quién pidió: el cliente guardado, si no el contacto del catálogo, si no "Sin cliente". */
export function contactLabel(
  order: Pick<Order, "contactName">,
  customerName?: string,
): string {
  return customerName ?? order.contactName ?? "Sin cliente";
}

/**
 * Cantidad de una línea: "2 docenas (24 u.)" si vino del catálogo con presentación;
 * si no, solo el número de unidades ("3").
 */
export function itemQuantityText(
  item: Pick<OrderItem, "qty" | "pack" | "packCount">,
): string {
  return item.pack && item.packCount
    ? describeQuantity({ pack: item.pack, packCount: item.packCount })
    : String(item.qty);
}

/**
 * Cliente de un pedido: el vinculado, o si no, el que tenga el teléfono del contacto
 * (el teléfono de ambos está en E.164, así que se compara tal cual).
 */
export function customerForOrder(
  order: Pick<Order, "customerId" | "contactPhone">,
  customers: readonly Customer[],
): Customer | undefined {
  if (order.customerId) return customers.find((c) => c.id === order.customerId);
  if (order.contactPhone) {
    return customers.find((c) => c.phone === order.contactPhone);
  }
  return undefined;
}

// ------------------------------------------------------------------
// Lista de espera por talla agotada (10.2)
// ------------------------------------------------------------------

/** Una persona que espera que vuelva una variante (sin repetirla aunque haya preguntado varias veces). */
export type WaitingPerson = {
  /** Cliente (id), si no su teléfono, si no el pedido: identifica a la persona. */
  key: string;
  /** Cliente guardado o nombre del contacto; vacío si no se sabe. */
  name?: string;
  /** E.164; sin teléfono no se puede abrir el chat (solo "Ya avisé"). */
  phone?: string;
  customerId?: string;
  /** Pedidos donde espera esa variante. */
  orderIds: string[];
  /** Fecha de la consulta más antigua (ISO). */
  since: string;
};

/**
 * Quién espera cada variante. Cuenta una línea de consulta/cotización abierta
 * (`inquiry`/`quoted`) cuya cantidad **hoy no alcanza** con el stock dado
 * (`stockByVariant`; una variante que no aparece no cuenta). La más antigua primero.
 * No guarda nada: quien ya fue avisado deja de aparecer en cuanto hay stock.
 */
export function waitingByVariant(
  orders: readonly Order[],
  customers: readonly Customer[],
  stockByVariant: ReadonlyMap<string, number>,
): Map<string, WaitingPerson[]> {
  const byVariant = new Map<string, Map<string, WaitingPerson>>();
  const oldestFirst = [...orders].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  for (const order of oldestFirst) {
    if (order.status !== "inquiry" && order.status !== "quoted") continue;
    const waiting = order.items.filter(
      (i) =>
        i.qty > (stockByVariant.get(i.variantId) ?? Number.POSITIVE_INFINITY),
    );
    if (waiting.length === 0) continue;
    const customer = customerForOrder(order, customers);
    const phone = customer?.phone ?? order.contactPhone;
    const key = customer?.id ?? order.contactPhone ?? `order:${order.id}`;
    for (const item of waiting) {
      const people =
        byVariant.get(item.variantId) ?? new Map<string, WaitingPerson>();
      const person = people.get(key) ?? {
        key,
        ...((customer?.name ?? order.contactName) && {
          name: customer?.name ?? order.contactName,
        }),
        ...(phone && { phone }),
        ...(customer && { customerId: customer.id }),
        orderIds: [],
        since: order.createdAt,
      };
      if (!person.orderIds.includes(order.id)) person.orderIds.push(order.id);
      people.set(key, person);
      byVariant.set(item.variantId, people);
    }
  }
  return new Map(
    [...byVariant].map(([variantId, people]) => [
      variantId,
      [...people.values()],
    ]),
  );
}

// ------------------------------------------------------------------
// Liberar apartados vencidos (10.4)
// ------------------------------------------------------------------

/** Apartados cuya fecha límite ya pasó, el más atrasado primero. */
export function expiredReservations(
  orders: readonly Order[],
  now: Date = new Date(),
): Order[] {
  return orders
    .filter((o) => o.status === "reserved" && isOverdue(o.dueDate, now))
    .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""));
}

/** Stock que vuelve a una variante al cancelar apartados. */
export type ReleasedStock = {
  variantId: string;
  productName: string;
  size: string;
  color: string;
  qty: number;
};

export type ReleasePlan = {
  stock: ReleasedStock[];
  /** Total de prendas que vuelven. */
  units: number;
  /** Apartados con dinero cobrado (`paidAmount > 0`): piden confirmación aparte. */
  withPayment: Order[];
};

/** Qué pasa al cancelar estos apartados: stock por variante y cuáles tienen abonos. */
export function releasePlan(orders: readonly Order[]): ReleasePlan {
  const byVariant = new Map<string, ReleasedStock>();
  for (const order of orders) {
    for (const item of order.items) {
      const prev = byVariant.get(item.variantId);
      if (prev) prev.qty += item.qty;
      else
        byVariant.set(item.variantId, {
          variantId: item.variantId,
          productName: item.snapshot.productName,
          size: item.snapshot.size,
          color: item.snapshot.color,
          qty: item.qty,
        });
    }
  }
  const stock = [...byVariant.values()];
  return {
    stock,
    units: stock.reduce((sum, s) => sum + s.qty, 0),
    withPayment: orders.filter((o) => o.paidAmount > 0),
  };
}
