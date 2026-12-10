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
  "catalogo",
] as const;
export const PAYMENT_METHODS = [
  "efectivo",
  "transferencia",
  "pago_movil",
  "otro",
] as const;

/** Presentaciones de venta del catálogo público: unidad, tercio, media docena y docena. */
export const CATALOG_PACKS = ["unit", "third", "half_dozen", "dozen"] as const;
export const CatalogPackSchema = z.enum(CATALOG_PACKS);
export type CatalogPack = z.infer<typeof CatalogPackSchema>;
/** Prendas que trae cada presentación. */
export const CATALOG_PACK_UNITS: Record<CatalogPack, number> = {
  unit: 1,
  third: 3,
  half_dozen: 6,
  dozen: 12,
};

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
  /**
   * Solo pedidos del catálogo público: presentación elegida y cuántas
   * (`qty` = `packCount` × unidades de la presentación).
   */
  pack: CatalogPackSchema.optional(),
  packCount: z.number().int().min(1).optional(),
  /**
   * Foto del momento de la consulta: la variante no alcanzaba (`stock < qty`). Marca a
   * quien queda **esperando** que vuelva la talla (lista de espera, 10.2).
   */
  askedOutOfStock: z.boolean().optional(),
  /** Cuándo se le avisó a esta persona que la variante volvió ("ya avisé"). */
  restockNotifiedAt: isoDate.optional(),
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
  /** Solicitudes del catálogo público: quién la envió (E.164), aunque ya sea cliente. */
  contactName: z.string().optional(),
  contactPhone: z.string().optional(),
  /** Solicitudes del catálogo: cuándo la vio alguien de la tienda (vacío = nueva). */
  seenAt: isoDate.optional(),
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
  /** Catálogo público (Etapa 3): apagado por defecto. */
  catalogEnabled: z.boolean().default(false),
  /** Link del catálogo: `/c/<slug>`. Vacío = sin definir. */
  slug: z
    .string()
    .min(3, "Mínimo 3 caracteres")
    .max(40, "Máximo 40 caracteres")
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Usa solo letras minúsculas, números y guiones",
    )
    .optional(),
  /** WhatsApp de la tienda (E.164) para "Avisar por WhatsApp" desde el catálogo. */
  whatsappPhone: z
    .string()
    .regex(/^\+\d{8,15}$/, "Revisa el número de WhatsApp")
    .optional(),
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

/** Límites de una solicitud pública (también los aplica la BD en 9.5). */
export const CATALOG_LIMITS = {
  maxLines: 10,
  maxPackCount: 20,
  maxUnits: 240,
  nameMin: 2,
  nameMax: 60,
  /** Solicitudes por hora desde un mismo teléfono. */
  perPhonePerHour: 3,
  /** Solicitudes por hora a una misma tienda (aunque cambien de teléfono). */
  perStorePerHour: 60,
} as const;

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

export const CatalogRequestSchema = z
  .object({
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
      .max(
        CATALOG_LIMITS.maxLines,
        `Máximo ${CATALOG_LIMITS.maxLines} prendas`,
      ),
    /** Campo trampa: las personas lo dejan vacío; los bots lo llenan. */
    website: z.string().default(""),
  })
  .superRefine((req, ctx) => {
    const units = req.items.reduce(
      (sum, it) => sum + it.packCount * CATALOG_PACK_UNITS[it.pack],
      0,
    );
    if (units > CATALOG_LIMITS.maxUnits) {
      ctx.addIssue({
        code: "custom",
        path: ["items"],
        message: `Máximo ${CATALOG_LIMITS.maxUnits} prendas por solicitud`,
      });
    }
  });

/** Lo que ve el público al abrir el link: la tienda y sus prendas activas. */
export const PublicCatalogSchema = z.object({
  storeName: z.string().min(1),
  currency: z.string().length(3),
  locale: z.string().min(2),
  whatsappPhone: z.string().optional(),
  products: z.array(PublicProductSchema),
});

/** Confirmación al enviar una solicitud: solo el número de pedido. */
export const CatalogReceiptSchema = z.object({
  orderNumber: z.string().regex(/^#\d{4,}$/),
});

export type PublicVariant = z.infer<typeof PublicVariantSchema>;
export type PublicProduct = z.infer<typeof PublicProductSchema>;
export type CatalogRequestItem = z.infer<typeof CatalogRequestItemSchema>;
export type CatalogRequest = z.infer<typeof CatalogRequestSchema>;
export type PublicCatalog = z.infer<typeof PublicCatalogSchema>;
export type CatalogReceipt = z.infer<typeof CatalogReceiptSchema>;
