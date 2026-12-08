import { z } from "zod";
import {
  type DashboardMetrics,
  rankSizes,
  sortDueSoon,
  sortLowStock,
} from "../../domain/metrics";
import { formatOrderNumber } from "./mappers";

/**
 * Respuesta de la RPC `dashboard_metrics` (0006_metrics.sql), validada con zod.
 * La base agrega y filtra por zona horaria de la tienda; el orden y el top 5 los aplica
 * el cliente con las mismas funciones que el mock (`domain/metrics.ts`).
 */
const int = z.number().int();
const SizeCountSchema = z.object({ size: z.string(), count: int });

export const DashboardRpcSchema = z.object({
  timezone: z.string(),
  today: z.string(),
  salesToday: z.object({ count: int, amount: int }),
  reservedCount: int,
  reservedAmount: int,
  receivable: int,
  dueSoon: z.array(
    z.object({
      orderId: z.string(),
      number: int.min(1),
      customerId: z.string().nullable(),
      dueDate: z.iso.datetime({ offset: true }),
      days: int,
      balance: int,
    }),
  ),
  topSizes: z.object({
    today: z.array(SizeCountSchema),
    week: z.array(SizeCountSchema),
  }),
  lowStock: z.array(
    z.object({
      variantId: z.string(),
      productId: z.string(),
      productName: z.string(),
      size: z.string(),
      color: z.string(),
      stock: int,
    }),
  ),
});

export function dashboardFromRpc(raw: unknown): DashboardMetrics {
  const r = DashboardRpcSchema.parse(raw);
  return {
    salesToday: r.salesToday,
    reservedAmount: r.reservedAmount,
    receivable: r.receivable,
    reservedCount: r.reservedCount,
    dueSoon: sortDueSoon(
      r.dueSoon.map((d) => ({
        orderId: d.orderId,
        number: formatOrderNumber(d.number),
        customerId: d.customerId ?? undefined,
        dueDate: d.dueDate,
        days: d.days,
        balance: d.balance,
      })),
    ),
    topSizes: {
      today: rankSizes(r.topSizes.today),
      week: rankSizes(r.topSizes.week),
    },
    lowStock: sortLowStock(r.lowStock),
  };
}
