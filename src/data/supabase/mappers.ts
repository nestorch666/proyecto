import {
  type Customer,
  CustomerSchema,
  type Order,
  OrderSchema,
  type Payment,
  PaymentSchema,
  type Product,
  ProductSchema,
  type StoreSettings,
  StoreSettingsSchema,
  type Variant,
  VariantSchema,
} from "../../domain/schemas";
import type { CreateOrderInput } from "../repositories";
import type { Tables, TablesInsert, TablesUpdate } from "./types";

/** Filas de Postgres ↔ objetos de dominio validados con zod. */

export function productFromRow(row: Tables<"products">): Product {
  return ProductSchema.parse({
    id: row.id,
    name: row.name,
    category: row.category,
    photoUrl: row.photo_url ?? undefined,
    price: row.price,
    wholesalePrice: row.wholesale_price ?? undefined,
    active: row.active,
    createdAt: row.created_at,
  });
}

export function variantFromRow(row: Tables<"variants">): Variant {
  return VariantSchema.parse({
    id: row.id,
    productId: row.product_id,
    size: row.size,
    color: row.color,
    stock: row.stock,
    priceOverride: row.price_override ?? undefined,
  });
}

/** Columnas editables (las mismas que permite el GRANT de 0002). */
export function productToUpdate(p: Product): TablesUpdate<"products"> {
  return {
    name: p.name,
    category: p.category,
    photo_url: p.photoUrl ?? null,
    price: p.price,
    wholesale_price: p.wholesalePrice ?? null,
    active: p.active,
  };
}

export function productToInsert(
  p: Product,
  storeId: string,
): TablesInsert<"products"> {
  return {
    ...productToUpdate(p),
    id: p.id,
    store_id: storeId,
    name: p.name,
    category: p.category,
    price: p.price,
    created_at: p.createdAt,
  };
}

export function variantToUpdate(v: Variant): TablesUpdate<"variants"> {
  return {
    size: v.size,
    color: v.color,
    stock: v.stock,
    price_override: v.priceOverride ?? null,
  };
}

export function variantToInsert(
  v: Variant,
  storeId: string,
): TablesInsert<"variants"> {
  return {
    id: v.id,
    store_id: storeId,
    product_id: v.productId,
    size: v.size,
    color: v.color,
    stock: v.stock,
    price_override: v.priceOverride ?? null,
  };
}

export function settingsFromRow(row: Tables<"settings">): StoreSettings {
  return StoreSettingsSchema.parse({
    storeName: row.store_name,
    currency: row.currency,
    locale: row.locale,
    defaultDeliveryFee: row.default_delivery_fee,
    whatsappTemplate: row.whatsapp_template,
    reservationDays: row.reservation_days,
    paymentInfo: row.payment_info,
    catalogEnabled: row.catalog_enabled,
    slug: row.slug ?? undefined,
    whatsappPhone: row.whatsapp_phone ?? undefined,
  });
}

export function settingsToUpdate(s: StoreSettings): TablesUpdate<"settings"> {
  return {
    store_name: s.storeName,
    currency: s.currency,
    locale: s.locale,
    default_delivery_fee: s.defaultDeliveryFee,
    whatsapp_template: s.whatsappTemplate,
    reservation_days: s.reservationDays,
    payment_info: s.paymentInfo,
    catalog_enabled: s.catalogEnabled,
    slug: s.slug ?? null,
    whatsapp_phone: s.whatsappPhone ?? null,
  };
}

export function customerFromRow(row: Tables<"customers">): Customer {
  return CustomerSchema.parse({
    id: row.id,
    name: row.name,
    phone: row.phone,
    usualSize: row.usual_size ?? undefined,
    tags: row.tags,
    notes: row.notes ?? undefined,
    createdAt: row.created_at,
  });
}

/** Columnas editables (las mismas que permite el GRANT de 0002). */
export function customerToUpdate(c: Customer): TablesUpdate<"customers"> {
  return {
    name: c.name,
    phone: c.phone,
    usual_size: c.usualSize ?? null,
    tags: c.tags,
    notes: c.notes ?? null,
  };
}

export function customerToInsert(
  c: Customer,
  storeId: string,
): TablesInsert<"customers"> {
  return {
    ...customerToUpdate(c),
    id: c.id,
    store_id: storeId,
    name: c.name,
    phone: c.phone,
    created_at: c.createdAt,
  };
}

/** Número correlativo de la BD (42) → "#0042" (formato del dominio). */
export function formatOrderNumber(n: number): string {
  return `#${String(n).padStart(4, "0")}`;
}

export type OrderRow = Tables<"orders"> & {
  order_items: Tables<"order_items">[];
};

export function orderFromRow(row: OrderRow): Order {
  const items = [...row.order_items]
    .sort((a, b) => a.position - b.position)
    .map((i) => ({
      variantId: i.variant_id,
      snapshot: {
        productName: i.product_name,
        size: i.size,
        color: i.color,
        unitPrice: i.unit_price,
      },
      qty: i.qty,
      pack: i.pack ?? undefined,
      packCount: i.pack_count ?? undefined,
    }));
  return OrderSchema.parse({
    id: row.id,
    number: formatOrderNumber(row.number),
    customerId: row.customer_id ?? undefined,
    status: row.status,
    channel: row.channel,
    items,
    deliveryFee: row.delivery_fee,
    discount: row.discount,
    total: row.total,
    paidAmount: row.paid_amount,
    dueDate: row.due_date ?? undefined,
    contactName: row.contact_name ?? undefined,
    contactPhone: row.contact_phone ?? undefined,
    seenAt: row.seen_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    statusChangedAt: row.status_changed_at,
  });
}

export function paymentFromRow(row: Tables<"payments">): Payment {
  return PaymentSchema.parse({
    id: row.id,
    orderId: row.order_id,
    amount: row.amount,
    method: row.method,
    createdAt: row.created_at,
  });
}

/** `CreateOrderInput` → JSON que esperan `create_order` / `update_order` (0003). */
export function orderInputToRpc(input: CreateOrderInput) {
  return {
    customerId: input.customerId,
    channel: input.channel,
    items: input.items.map((i) => ({ variantId: i.variantId, qty: i.qty })),
    deliveryFee: input.deliveryFee,
    discount: input.discount,
    status: input.status,
    dueDate: input.dueDate,
    initialPayment: input.initialPayment,
  };
}
