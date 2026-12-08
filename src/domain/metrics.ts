import type { Order, Product, Variant } from "./schemas";

/** Métricas del panel de Inicio: funciones puras, sin React ni IO. */

export const DUE_SOON_DAYS = 2;
export const LOW_STOCK_THRESHOLD = 2;
export const TOP_SIZES_LIMIT = 5;
/** Ventana "7 días": hoy y los 6 días de calendario anteriores. */
export const WEEK_DAYS = 7;

export type SizeCount = { size: string; count: number };

export type DueSoonOrder = {
  orderId: string;
  number: string;
  customerId?: string;
  dueDate: string;
  /** 0 = vence hoy, negativo = ya venció. */
  days: number;
  balance: number;
};

export type LowStockVariant = {
  variantId: string;
  productId: string;
  productName: string;
  size: string;
  color: string;
  stock: number;
};

export type DashboardMetrics = {
  /** Pedidos entregados cuyo cambio a "delivered" ocurrió hoy. */
  salesToday: { count: number; amount: number };
  /** Suma de `total` de pedidos apartados. */
  reservedAmount: number;
  /** Suma de `total − paidAmount` de pedidos apartados. */
  receivable: number;
  reservedCount: number;
  /** Apartados con fecha límite en ≤ 2 días (incluye vencidos), el más urgente primero. */
  dueSoon: DueSoonOrder[];
  /** Tallas en items de pedidos creados en el período (cualquier estado). */
  topSizes: { today: SizeCount[]; week: SizeCount[] };
  /** Variantes activas con stock ≤ 2 (incluye agotadas), las más escasas primero. */
  lowStock: LowStockVariant[];
};

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

const DAY = 86_400_000;

/** Días de calendario (zona del dispositivo) de `now` a `iso`. */
function calendarDays(iso: string, now: Date): number {
  return Math.round((startOfDay(new Date(iso)) - startOfDay(now)) / DAY);
}

/** Orden de "tallas más consultadas": más veces primero; empate por talla (A–Z, números en orden). */
export function rankSizes(
  counts: readonly SizeCount[],
  limit = TOP_SIZES_LIMIT,
): SizeCount[] {
  return [...counts]
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.size.localeCompare(b.size, "es", { numeric: true }),
    )
    .slice(0, limit);
}

/** Apartados por vencer: el más urgente (o ya vencido) primero; empate por número. */
export function sortDueSoon(items: readonly DueSoonOrder[]): DueSoonOrder[] {
  return [...items].sort(
    (a, b) => a.days - b.days || a.number.localeCompare(b.number),
  );
}

/** Stock bajo: las más escasas primero; empate por nombre, talla, color y id (orden estable). */
export function sortLowStock(
  items: readonly LowStockVariant[],
): LowStockVariant[] {
  return [...items].sort(
    (a, b) =>
      a.stock - b.stock ||
      a.productName.localeCompare(b.productName, "es") ||
      a.size.localeCompare(b.size, "es", { numeric: true }) ||
      a.color.localeCompare(b.color, "es") ||
      a.variantId.localeCompare(b.variantId),
  );
}

export function topSizes(
  orders: readonly Order[],
  sinceDays: number,
  now: Date,
  limit = TOP_SIZES_LIMIT,
): SizeCount[] {
  const counts = new Map<string, number>();
  for (const order of orders) {
    const age = -calendarDays(order.createdAt, now);
    if (age < 0 || age >= sinceDays) continue;
    for (const item of order.items) {
      counts.set(
        item.snapshot.size,
        (counts.get(item.snapshot.size) ?? 0) + item.qty,
      );
    }
  }
  return rankSizes(
    [...counts].map(([size, count]) => ({ size, count })),
    limit,
  );
}

export function computeDashboard(input: {
  orders: readonly Order[];
  products: readonly Product[];
  variants: readonly Variant[];
  now: Date;
}): DashboardMetrics {
  const { orders, products, variants, now } = input;

  const delivered = orders.filter(
    (o) =>
      o.status === "delivered" && calendarDays(o.statusChangedAt, now) === 0,
  );
  const reserved = orders.filter((o) => o.status === "reserved");

  const dueSoon: DueSoonOrder[] = [];
  for (const o of reserved) {
    if (!o.dueDate) continue;
    const days = calendarDays(o.dueDate, now);
    if (days > DUE_SOON_DAYS) continue;
    dueSoon.push({
      orderId: o.id,
      number: o.number,
      customerId: o.customerId,
      dueDate: o.dueDate,
      days,
      balance: Math.max(0, o.total - o.paidAmount),
    });
  }

  const productById = new Map(products.map((p) => [p.id, p]));
  const lowStock: LowStockVariant[] = [];
  for (const v of variants) {
    const product = productById.get(v.productId);
    if (!product?.active || v.stock > LOW_STOCK_THRESHOLD) continue;
    lowStock.push({
      variantId: v.id,
      productId: product.id,
      productName: product.name,
      size: v.size,
      color: v.color,
      stock: v.stock,
    });
  }

  return {
    salesToday: {
      count: delivered.length,
      amount: delivered.reduce((acc, o) => acc + o.total, 0),
    },
    reservedAmount: reserved.reduce((acc, o) => acc + o.total, 0),
    receivable: reserved.reduce(
      (acc, o) => acc + Math.max(0, o.total - o.paidAmount),
      0,
    ),
    reservedCount: reserved.length,
    dueSoon: sortDueSoon(dueSoon),
    topSizes: {
      today: topSizes(orders, 1, now),
      week: topSizes(orders, WEEK_DAYS, now),
    },
    lowStock: sortLowStock(lowStock),
  };
}
