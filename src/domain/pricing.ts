import { multiplyCents, percentOf, subtractFloor, sumCents } from "./money";
import type { Customer, OrderItem, Product, Variant } from "./schemas";

/**
 * Mínimo de prendas (unidades en total, sumando modelos, tallas y colores)
 * para activar el precio mayorista automáticamente.
 * Punto único de cambio; en el futuro puede venir de `StoreSettings` por tienda.
 */
export const DEFAULT_WHOLESALE_MIN_QTY = 3;

export const WHOLESALE_TAG = "mayorista";

export type PricingRules = {
  wholesaleMinQty: number;
};

export const DEFAULT_PRICING_RULES: PricingRules = {
  wholesaleMinQty: DEFAULT_WHOLESALE_MIN_QTY,
};

/** Total de prendas (suma de cantidades). */
export function totalQty(items: readonly Pick<OrderItem, "qty">[]): number {
  return items.reduce((acc, i) => acc + i.qty, 0);
}

export function isWholesaleCustomer(
  customer: Pick<Customer, "tags"> | null | undefined,
): boolean {
  return (
    customer?.tags.some((t) => t.trim().toLowerCase() === WHOLESALE_TAG) ??
    false
  );
}

/**
 * Regla mixta: mayorista si el pedido suma ≥ `wholesaleMinQty` prendas
 * O el cliente tiene la etiqueta "mayorista".
 */
export function isWholesaleApplicable(
  qty: number,
  customer?: Pick<Customer, "tags"> | null,
  rules: PricingRules = DEFAULT_PRICING_RULES,
): boolean {
  return isWholesaleCustomer(customer) || qty >= rules.wholesaleMinQty;
}

/**
 * Precio unitario de una variante: `priceOverride` > mayorista (si aplica y existe)
 * > precio base del producto.
 */
export function unitPrice(
  product: Pick<Product, "price" | "wholesalePrice">,
  variant: Pick<Variant, "priceOverride">,
  wholesale: boolean,
): number {
  if (variant.priceOverride !== undefined) return variant.priceOverride;
  if (wholesale && product.wholesalePrice !== undefined) {
    return product.wholesalePrice;
  }
  return product.price;
}

export type DiscountInput =
  | { type: "amount"; value: number } // centavos
  | { type: "percent"; value: number };

export type PricingInput = {
  /** Líneas con su precio unitario ya resuelto. */
  lines: readonly { unitPrice: number; qty: number }[];
  deliveryFee?: number;
  discount?: DiscountInput;
  paidAmount?: number;
};

export type PricingResult = {
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  paidAmount: number;
  balance: number;
};

export function subtotal(
  lines: readonly { unitPrice: number; qty: number }[],
): number {
  return sumCents(lines.map((l) => multiplyCents(l.unitPrice, l.qty)));
}

/** Descuento en centavos, acotado al subtotal (nunca deja el total negativo). */
export function resolveDiscount(sub: number, discount?: DiscountInput): number {
  if (!discount) return 0;
  const raw =
    discount.type === "percent"
      ? percentOf(sub, discount.value)
      : discount.value;
  return Math.min(Math.max(0, raw), sub);
}

export function computePricing(input: PricingInput): PricingResult {
  const sub = subtotal(input.lines);
  const deliveryFee = input.deliveryFee ?? 0;
  const discount = resolveDiscount(sub, input.discount);
  const total = sub - discount + deliveryFee;
  const paidAmount = input.paidAmount ?? 0;
  return {
    subtotal: sub,
    deliveryFee,
    discount,
    total,
    paidAmount,
    balance: subtractFloor(total, paidAmount),
  };
}
