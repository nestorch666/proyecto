import type { Order } from "../../domain/schemas";

export * from "../../domain/metrics";

/** Máximo de solicitudes nuevas que muestra la tarjeta de Inicio. */
export const CATALOG_CARD_LIMIT = 3;

/** Prendas de un pedido (suma de cantidades; la presentación ya viene en `qty`). */
export function orderUnits(order: Pick<Order, "items">): number {
  return order.items.reduce((sum, i) => sum + i.qty, 0);
}

/** "3 prendas" / "1 prenda". */
export function unitsLabel(units: number): string {
  return `${units} ${units === 1 ? "prenda" : "prendas"}`;
}
