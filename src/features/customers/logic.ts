import { subtractFloor, sumCents } from "../../domain/money";
import type { Customer, Order } from "../../domain/schemas";
import { customerForOrder } from "../orders/logic";

export type CustomerSummary = {
  /** Fecha ISO de la última compra (pedido entregado), si hay. */
  lastPurchaseAt?: string;
  /** Saldo pendiente en apartados (centavos). */
  pendingBalance: number;
};

const digitsOf = (s: string) => s.replace(/\D/g, "");

/** Busca por nombre (sin acentos ni mayúsculas) o por dígitos del teléfono. */
export function matchesCustomerQuery(
  customer: Pick<Customer, "name" | "phone">,
  query: string,
): boolean {
  const q = query.trim();
  if (q === "") return true;
  const norm = (s: string) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (norm(customer.name).includes(norm(q))) return true;
  const qDigits = digitsOf(q);
  return qDigits !== "" && digitsOf(customer.phone).includes(qDigits);
}

export function filterCustomers(
  customers: readonly Customer[],
  query: string,
  tag: string | null,
): Customer[] {
  return customers.filter(
    (c) =>
      matchesCustomerQuery(c, query) &&
      (tag === null || c.tags.some((t) => t.toLowerCase() === tag)),
  );
}

/** Etiquetas presentes, las conocidas primero y luego las libres. */
export function collectTags(customers: readonly Customer[]): string[] {
  const known = ["minorista", "mayorista", "frecuente", "vip"];
  const present = new Set(
    customers.flatMap((c) => c.tags.map((t) => t.toLowerCase())),
  );
  const free = [...present].filter((t) => !known.includes(t)).sort();
  return [...known.filter((t) => present.has(t)), ...free];
}

/** Última compra (entregado) y saldo pendiente (apartados) por cliente. */
export function summarizeCustomers(
  orders: readonly Order[],
): Map<string, CustomerSummary> {
  const result = new Map<string, CustomerSummary>();
  const reservedBalances = new Map<string, number[]>();
  for (const o of orders) {
    if (!o.customerId) continue;
    const s = result.get(o.customerId) ?? { pendingBalance: 0 };
    if (o.status === "delivered") {
      if (!s.lastPurchaseAt || o.statusChangedAt > s.lastPurchaseAt)
        s.lastPurchaseAt = o.statusChangedAt;
    } else if (o.status === "reserved") {
      const list = reservedBalances.get(o.customerId) ?? [];
      list.push(subtractFloor(o.total, o.paidAmount));
      reservedBalances.set(o.customerId, list);
    }
    result.set(o.customerId, s);
  }
  for (const [id, list] of reservedBalances) {
    const s = result.get(id);
    if (s) s.pendingBalance = sumCents(list);
  }
  return result;
}

export type CustomerStats = {
  /** Suma de pedidos entregados (centavos). */
  totalPurchased: number;
  /** Todos los pedidos del cliente, en cualquier estado. */
  orderCount: number;
  /** Por cobrar en apartados (centavos). */
  pendingBalance: number;
};

/** Pedidos de un cliente, más recientes primero. */
export function ordersOfCustomer(
  orders: readonly Order[],
  customerId: string,
): Order[] {
  return orders
    .filter((o) => o.customerId === customerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Resumen de la ficha: total comprado, nº de pedidos y saldo pendiente. */
export function customerStats(customerOrders: readonly Order[]): CustomerStats {
  return {
    totalPurchased: sumCents(
      customerOrders
        .filter((o) => o.status === "delivered")
        .map((o) => o.total),
    ),
    orderCount: customerOrders.length,
    pendingBalance: sumCents(
      customerOrders
        .filter((o) => o.status === "reserved")
        .map((o) => subtractFloor(o.total, o.paidAmount)),
    ),
  };
}

// ------------------------------------------------------------------
// Seguimiento de clientas (10.3)
// ------------------------------------------------------------------

/** Días sin comprar para considerar inactiva a una clienta. */
export const INACTIVE_DAYS = 60;
/** Días sin movimiento en una consulta/cotización para dar seguimiento. */
export const STALE_QUOTE_DAYS = 3;

const DAY_MS = 86_400_000;

/** Una persona a la que conviene escribirle. */
export type FollowUp = {
  /** Cliente (id), si no su teléfono, si no el pedido. */
  key: string;
  name?: string;
  /** E.164; sin teléfono no se puede abrir el chat. */
  phone?: string;
  customerId?: string;
  /** Pedido de la cotización parada (solo en "sin cerrar"). */
  orderId?: string;
  /** Fecha desde la que cuenta (última compra / último movimiento), ISO. */
  since: string;
  /** Días completos desde `since`. */
  days: number;
};

const daysBetween = (iso: string, now: Date) =>
  Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS);

const personKey = (order: Order, customer: Customer | undefined) =>
  customer?.id ?? order.contactPhone ?? `order:${order.id}`;

const isOpen = (o: Pick<Order, "status">) =>
  o.status === "inquiry" || o.status === "quoted" || o.status === "reserved";

/**
 * Clientas que compraron antes y llevan `days` o más sin comprar. Excluye a quien tiene
 * una consulta, cotización o apartado abierto (ya está en otro flujo). Las más antiguas
 * primero.
 */
export function inactiveCustomers(
  customers: readonly Customer[],
  orders: readonly Order[],
  now: Date,
  days: number = INACTIVE_DAYS,
): FollowUp[] {
  const lastPurchase = new Map<string, string>();
  const busy = new Set<string>();
  for (const o of orders) {
    const customer = customerForOrder(o, customers);
    if (!customer) continue;
    if (o.status === "delivered") {
      const prev = lastPurchase.get(customer.id);
      if (!prev || o.statusChangedAt > prev)
        lastPurchase.set(customer.id, o.statusChangedAt);
    } else if (isOpen(o)) busy.add(customer.id);
  }
  const result: FollowUp[] = [];
  for (const c of customers) {
    const since = lastPurchase.get(c.id);
    if (!since || busy.has(c.id)) continue;
    const elapsed = daysBetween(since, now);
    if (elapsed < days) continue;
    result.push({
      key: c.id,
      name: c.name,
      phone: c.phone,
      customerId: c.id,
      since,
      days: elapsed,
    });
  }
  return result.sort((a, b) => a.since.localeCompare(b.since));
}

/**
 * Personas que preguntaron o recibieron cotización y no cerraron: su movimiento más
 * reciente en consultas/cotizaciones tiene `days` o más, y no apartaron ni compraron
 * después. Una persona cuenta una vez. Las más antiguas primero.
 */
export function staleQuotes(
  orders: readonly Order[],
  customers: readonly Customer[],
  now: Date,
  days: number = STALE_QUOTE_DAYS,
): FollowUp[] {
  const latestOpen = new Map<string, { order: Order; customer?: Customer }>();
  const closedAt = new Map<string, string>();
  for (const o of orders) {
    const customer = customerForOrder(o, customers);
    const key = personKey(o, customer);
    if (o.status === "inquiry" || o.status === "quoted") {
      const prev = latestOpen.get(key);
      if (!prev || o.statusChangedAt > prev.order.statusChangedAt)
        latestOpen.set(key, { order: o, ...(customer && { customer }) });
    } else if (o.status === "reserved" || o.status === "delivered") {
      const prev = closedAt.get(key);
      if (!prev || o.statusChangedAt > prev)
        closedAt.set(key, o.statusChangedAt);
    }
  }
  const result: FollowUp[] = [];
  for (const [key, { order, customer }] of latestOpen) {
    const elapsed = daysBetween(order.statusChangedAt, now);
    if (elapsed < days) continue;
    const later = closedAt.get(key);
    if (later && later > order.statusChangedAt) continue;
    const name = customer?.name ?? order.contactName;
    const phone = customer?.phone ?? order.contactPhone;
    result.push({
      key,
      ...(name && { name }),
      ...(phone && { phone }),
      ...(customer && { customerId: customer.id }),
      orderId: order.id,
      since: order.statusChangedAt,
      days: elapsed,
    });
  }
  return result.sort((a, b) => a.since.localeCompare(b.since));
}
