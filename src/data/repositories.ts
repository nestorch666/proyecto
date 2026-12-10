import type { DashboardMetrics } from "../domain/metrics";
import type { TransitionError } from "../domain/orderStatus";
import type { DiscountInput } from "../domain/pricing";
import type {
  CatalogReceipt,
  CatalogRequest,
  Customer,
  Order,
  OrderChannel,
  OrderStatus,
  Payment,
  PaymentMethod,
  Product,
  PublicCatalog,
  StoreSettings,
  Variant,
} from "../domain/schemas";

/** Contrato único de datos: lo implementan el mock (Etapa 1) y Supabase (Etapa 2). */

export type ProductWithVariants = { product: Product; variants: Variant[] };

export type CustomerInput = Omit<Customer, "id" | "createdAt"> & {
  id?: string;
};

export type CreateOrderInput = {
  customerId?: string;
  channel: OrderChannel;
  items: { variantId: string; qty: number }[];
  deliveryFee?: number;
  discount?: DiscountInput;
  /**
   * Estado inicial; por defecto "quoted". Con "reserved" o "delivered" el pedido se
   * crea y mueve el stock en una sola operación atómica (si no alcanza, no se crea nada
   * y se lanza `OrderTransitionError`).
   */
  status?: Extract<
    OrderStatus,
    "inquiry" | "quoted" | "reserved" | "delivered"
  >;
  /** Solo "reserved": fecha límite (ISO); por defecto hoy + días de apartado de la tienda. */
  dueDate?: string;
  /** Abono inicial (no puede superar el total); lanza `InvalidPaymentError`. */
  initialPayment?: PaymentInput;
};

export type PaymentInput = { amount: number; method: PaymentMethod };

export type ImportCatalogResult = { products: number; variants: number };
export type ImportCustomersResult = { created: number };

export type Counts = { products: number; customers: number; orders: number };

export interface ProductsRepo {
  /** Todos los productos con sus variantes, más recientes primero. */
  list(): Promise<ProductWithVariants[]>;
  get(id: string): Promise<ProductWithVariants>;
  /** Alta o edición (upsert por id) de producto y variantes. */
  save(input: ProductWithVariants): Promise<ProductWithVariants>;
  updateStock(variantId: string, stock: number): Promise<Variant>;
  /**
   * Importación masiva (CSV): crea los productos y variantes del plan en UNA operación
   * atómica (todo o nada). Las variantes ya existentes (mismo id o talla+color en el
   * producto) se omiten, así que repetir la llamada no duplica. El plan ya viene sin
   * duplicados (`planCatalogImport`).
   */
  importCatalog(plan: {
    products: Product[];
    variants: Variant[];
  }): Promise<ImportCatalogResult>;
}

export interface CustomersRepo {
  /** Orden alfabético. */
  list(): Promise<Customer[]>;
  get(id: string): Promise<Customer>;
  findByPhone(phone: string): Promise<Customer | null>;
  /** Normaliza el teléfono; lanza `DuplicatePhoneError` si ya existe. */
  save(input: CustomerInput): Promise<Customer>;
  /**
   * Importación masiva (CSV) en una sola operación atómica. Los teléfonos ya registrados
   * se omiten (no se pisan clientes); devuelve cuántos se crearon.
   */
  importMany(customers: Customer[]): Promise<ImportCustomersResult>;
}

export interface OrdersRepo {
  /** Más recientes primero; filtra por estado si se indica. */
  list(status?: OrderStatus): Promise<Order[]>;
  get(id: string): Promise<Order>;
  create(input: CreateOrderInput): Promise<Order>;
  /**
   * Reemplaza el contenido (cliente, canal, prendas, delivery, descuento) y el estado
   * de una consulta o cotización, conservando id, número y fecha de creación. Mismas
   * reglas que `create` (stock atómico al apartar/entregar, abono ≤ total). Si el pedido
   * ya está apartado, entregado o cancelado lanza `OrderTransitionError`.
   */
  update(orderId: string, input: CreateOrderInput): Promise<Order>;
  /** Único punto que mueve stock (en Etapa 2: RPC atómica). */
  transition(orderId: string, to: OrderStatus): Promise<Order>;
  /**
   * Marca una solicitud del catálogo como vista (`seenAt` = ahora). Si ya estaba vista
   * no cambia nada. No toca estado, stock ni prendas.
   */
  markSeen(orderId: string): Promise<Order>;
  /**
   * Vincula (o cambia) el cliente de un pedido sin tocar nada más: conserva prendas,
   * presentación, contacto y estado. `NotFoundError` si el pedido o el cliente no existen.
   */
  setCustomer(orderId: string, customerId: string): Promise<Order>;
  /**
   * "Ya avisé": marca como avisadas (`restockNotifiedAt` = ahora) las líneas de esa variante
   * en el pedido. Idempotente: no cambia la fecha de una línea ya avisada. No toca estado,
   * stock ni cantidades. `NotFoundError` si el pedido no existe o no tiene esa variante.
   */
  markRestockNotified(orderId: string, variantId: string): Promise<Order>;
  listPayments(orderId: string): Promise<Payment[]>;
  addPayment(orderId: string, input: PaymentInput): Promise<Order>;
}

export interface SettingsRepo {
  get(): Promise<StoreSettings>;
  update(patch: Partial<StoreSettings>): Promise<StoreSettings>;
}

export interface MetricsRepo {
  counts(): Promise<Counts>;
  /** Métricas del panel de Inicio calculadas con la fecha actual del repositorio. */
  dashboard(): Promise<DashboardMetrics>;
}

/**
 * Catálogo público (Etapa 3): lo usa una persona SIN sesión. Solo estos dos métodos;
 * en Supabase serán dos funciones RPC abiertas al público (9.5).
 */
export interface PublicCatalogRepo {
  /** Prendas activas con precio de venta y disponible/agotado. `NotFoundError` si el link no existe o está apagado. */
  getCatalog(slug: string): Promise<PublicCatalog>;
  /**
   * Registra la solicitud como pedido "Preguntó" (canal catálogo). No aparta stock.
   * Si el teléfono ya es de un cliente se vincula sin modificar sus datos.
   * `RateLimitError` si el teléfono (3/hora) o la tienda (60/hora) superan el límite.
   */
  submitRequest(slug: string, request: CatalogRequest): Promise<CatalogReceipt>;
}

export type Repositories = {
  products: ProductsRepo;
  customers: CustomersRepo;
  orders: OrdersRepo;
  settings: SettingsRepo;
  metrics: MetricsRepo;
  publicCatalog: PublicCatalogRepo;
};

// ------------------------------------------------------------------ Errores

export class NotFoundError extends Error {
  constructor(
    readonly entity: string,
    readonly id: string,
  ) {
    super(`No se encontró: ${entity}`);
    this.name = "NotFoundError";
  }
}

export class DuplicatePhoneError extends Error {
  constructor(readonly existing: Customer) {
    super(`Ya existe: ${existing.name}`);
    this.name = "DuplicatePhoneError";
  }
}

export class InvalidPhoneError extends Error {
  constructor() {
    super("Teléfono inválido");
    this.name = "InvalidPhoneError";
  }
}

/** Demasiadas solicitudes seguidas del mismo teléfono o a la misma tienda. */
export class RateLimitError extends Error {
  constructor(readonly scope: "phone" | "store") {
    super(
      scope === "phone"
        ? "Ya enviaste varias solicitudes. Intenta de nuevo en un rato."
        : "La tienda recibió muchas solicitudes. Intenta de nuevo en un rato.",
    );
    this.name = "RateLimitError";
  }
}

/** Transición no permitida o stock insuficiente (detalle tipado en `detail`). */
export class OrderTransitionError extends Error {
  constructor(readonly detail: TransitionError) {
    super(
      detail.code === "invalid_transition"
        ? "Ese cambio de estado no está permitido"
        : "No hay stock suficiente",
    );
    this.name = "OrderTransitionError";
  }
}

export class InvalidPaymentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidPaymentError";
  }
}
