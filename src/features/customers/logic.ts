import { subtractFloor, sumCents } from "../../domain/money";
import type { Customer, Order } from "../../domain/schemas";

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
