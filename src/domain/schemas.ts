import { z } from "zod";

/** Entero de centavos ≥ 0. */
const cents = z
  .number()
  .int("Debe ser un monto en centavos")
  .min(0, "No puede ser negativo");
const id = z.string().min(1);
const isoDate = z.iso.datetime({ offset: true });

export const CUSTOMER_BASE_TAGS = [
  "minorista",
  "mayorista",
  "frecuente",
  "vip",
] as const;
export const ORDER_STATUSES = [
  "inquiry",
  "quoted",
  "reserved",
  "delivered",
  "cancelled",
] as const;
export const ORDER_CHANNELS = [
  "whatsapp",
  "instagram",
  "facebook",
  "tienda",
] as const;
export const PAYMENT_METHODS = [
  "efectivo",
  "transferencia",
  "pago_movil",
  "otro",
] as const;

export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export const OrderChannelSchema = z.enum(ORDER_CHANNELS);
export const PaymentMethodSchema = z.enum(PAYMENT_METHODS);

export const ProductSchema = z.object({
  id,
  name: z.string().trim().min(1, "Escribe el nombre"),
  category: z.string().trim().min(1, "Elige una categoría"),
  photoUrl: z.string().optional(),
  price: cents,
  wholesalePrice: cents.optional(),
  active: z.boolean(),
  createdAt: isoDate,
});

export const VariantSchema = z.object({
  id,
  productId: id,
  size: z.string().trim().min(1, "Elige la talla"),
  color: z.string().trim().min(1, "Elige el color"),
  stock: z
    .number()
    .int("Debe ser entero")
    .min(0, "El stock no puede ser negativo"),
  priceOverride: cents.optional(),
});

export const CustomerSchema = z.object({
  id,
  name: z.string().trim().min(1, "Escribe el nombre"),
  /** E.164, ej. +584141234567 */
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/, "Teléfono inválido"),
  usualSize: z.string().trim().min(1).optional(),
  tags: z.array(z.string().trim().min(1)),
  notes: z.string().optional(),
  createdAt: isoDate,
});

export const OrderItemSchema = z.object({
  variantId: id,
  snapshot: z.object({
    productName: z.string(),
    size: z.string(),
    color: z.string(),
    unitPrice: cents,
  }),
  qty: z.number().int().min(1, "Mínimo 1"),
});

export const OrderSchema = z.object({
  id,
  /** Correlativo legible, ej. "#0042" */
  number: z.string().regex(/^#\d{4,}$/),
  customerId: id.optional(),
  status: OrderStatusSchema,
  channel: OrderChannelSchema,
  items: z.array(OrderItemSchema),
  deliveryFee: cents,
  discount: cents,
  total: cents,
  paidAmount: cents,
  dueDate: isoDate.optional(),
  createdAt: isoDate,
  updatedAt: isoDate,
  statusChangedAt: isoDate,
});

export const PaymentSchema = z.object({
  id,
  orderId: id,
  amount: cents.refine((v) => v > 0, "El abono debe ser mayor a 0"),
  method: PaymentMethodSchema,
  createdAt: isoDate,
});

export const StoreSettingsSchema = z.object({
  storeName: z.string().trim().min(1, "Escribe el nombre de la tienda"),
  currency: z.string().length(3),
  locale: z.string().min(2),
  defaultDeliveryFee: cents,
  whatsappTemplate: z.string(),
  reservationDays: z.number().int().min(1),
  /** Datos de pago (banco, cuenta, titular); alimentan el marcador {pago}. */
  paymentInfo: z.string().default(""),
});

export type OrderStatus = z.infer<typeof OrderStatusSchema>;
export type OrderChannel = z.infer<typeof OrderChannelSchema>;
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;
export type Product = z.infer<typeof ProductSchema>;
export type Variant = z.infer<typeof VariantSchema>;
export type Customer = z.infer<typeof CustomerSchema>;
export type OrderItem = z.infer<typeof OrderItemSchema>;
export type Order = z.infer<typeof OrderSchema>;
export type Payment = z.infer<typeof PaymentSchema>;
export type StoreSettings = z.infer<typeof StoreSettingsSchema>;
