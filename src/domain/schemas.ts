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

// ------------------------------------------------------------------
// Catálogo público (Etapa 3). Esquemas independientes de Order/OrderItem:
// su integración con pedidos y base de datos llega en 9.2.
// ------------------------------------------------------------------

/** Presentaciones de venta: unidad, tercio (3), media docena (6) y docena (12). */
export const CATALOG_PACKS = ["unit", "third", "half_dozen", "dozen"] as const;

/** Límites de una solicitud pública (también los aplica la BD en 9.5). */
export const CATALOG_LIMITS = {
  maxLines: 10,
  maxPackCount: 20,
  maxUnits: 240,
  nameMin: 2,
  nameMax: 60,
} as const;

export const CatalogPackSchema = z.enum(CATALOG_PACKS);

/** Variante vista por el público: solo disponible / agotado, nunca el stock. */
export const PublicVariantSchema = z.object({
  id,
  size: z.string().min(1),
  color: z.string().min(1),
  available: z.boolean(),
});

/** Prenda vista por el público: precio de venta; sin mayorista ni stock. */
export const PublicProductSchema = z.object({
  id,
  name: z.string().min(1),
  category: z.string().min(1),
  photoUrl: z.string().optional(),
  price: cents,
  variants: z.array(PublicVariantSchema),
});

export const CatalogRequestItemSchema = z.object({
  variantId: id,
  pack: CatalogPackSchema,
  packCount: z
    .number()
    .int("Debe ser un número entero")
    .min(1, "Mínimo 1")
    .max(CATALOG_LIMITS.maxPackCount, `Máximo ${CATALOG_LIMITS.maxPackCount}`),
});

export const CatalogRequestSchema = z.object({
  name: z
    .string()
    .trim()
    .min(CATALOG_LIMITS.nameMin, "Escribe tu nombre")
    .max(CATALOG_LIMITS.nameMax, `Máximo ${CATALOG_LIMITS.nameMax} letras`),
  /** E.164 (se normaliza antes con `normalizePhone`). */
  phone: z.string().regex(/^\+\d{8,15}$/, "Revisa tu número de teléfono"),
  items: z
    .array(CatalogRequestItemSchema)
    .min(1, "Elige al menos una prenda")
    .max(CATALOG_LIMITS.maxLines, `Máximo ${CATALOG_LIMITS.maxLines} prendas`),
  /** Campo trampa: las personas lo dejan vacío; los bots lo llenan. */
  website: z.string().default(""),
});

export type CatalogPack = z.infer<typeof CatalogPackSchema>;
export type PublicVariant = z.infer<typeof PublicVariantSchema>;
export type PublicProduct = z.infer<typeof PublicProductSchema>;
export type CatalogRequestItem = z.infer<typeof CatalogRequestItemSchema>;
export type CatalogRequest = z.infer<typeof CatalogRequestSchema>;
