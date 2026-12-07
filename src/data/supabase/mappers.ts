import {
  type Customer,
  CustomerSchema,
  type Product,
  ProductSchema,
  type StoreSettings,
  StoreSettingsSchema,
  type Variant,
  VariantSchema,
} from "../../domain/schemas";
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
