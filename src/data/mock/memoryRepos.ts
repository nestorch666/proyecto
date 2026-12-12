import { z } from "zod";
import {
  type ActivityDraft,
  productActivity,
  settingsActivity,
  variantActivity,
} from "../../domain/activity";
import { computeDashboard } from "../../domain/metrics";
import { planTransition } from "../../domain/orderStatus";
import type { Permission } from "../../domain/permissions";
import {
  computePricing,
  isWholesaleApplicable,
  unitPrice,
} from "../../domain/pricing";
import {
  CATALOG_LIMITS,
  CATALOG_PACK_UNITS,
  type CatalogRequest,
  CatalogRequestSchema,
  type Customer,
  CustomerSchema,
  type Order,
  OrderSchema,
  type Payment,
  PaymentSchema,
  type Product,
  ProductSchema,
  type PublicProduct,
  StoreSettingsSchema,
  type Variant,
  VariantSchema,
} from "../../domain/schemas";
import { normalizePhone } from "../../lib/phone";
import {
  type CreateOrderInput,
  DuplicatePhoneError,
  InvalidPaymentError,
  InvalidPhoneError,
  NotFoundError,
  OrderTransitionError,
  RateLimitError,
  type Repositories,
} from "../repositories";
import { createSeed, type SeedData } from "./seed";
import { createMemoryStaff, type DemoRole } from "./staffMemory";

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const STORAGE_KEY = "crm-tienda:demo-data:v1";
export const DEFAULT_LATENCY_MS = 150;

export type MemoryReposOptions = {
  /** Dónde persistir; `null` = solo memoria. Por defecto `localStorage` si existe. */
  storage?: StorageLike | null;
  latencyMs?: number;
  /** Reloj inyectable (tests). */
  now?: () => Date;
  /** Semilla inicial y para `reset()`. */
  seedFactory?: (now: Date) => SeedData;
  idFactory?: () => string;
};

export type MemoryRepos = Repositories & {
  /** Restaura los datos iniciales de la tarea 1.3 (y el personal del demo) y los persiste. */
  reset(): Promise<void>;
  /** Solo demo: con qué rol se "entra" (una cuenta de demo por rol). */
  setDemoRole(role: DemoRole): void;
  demoRole(): DemoRole;
};

/**
 * Permiso que exige cada método (el resto: ser persona activa de la tienda). Igual que
 * las políticas RLS de 0011: catálogo para owner/catalog_manager, ajustes solo owner.
 */
type Guard = Permission | "member";
function guarded<T extends object>(
  repo: T,
  ensure: (p?: Permission) => void,
  rules: Partial<Record<keyof T, Guard>> = {},
): T {
  const out: Record<string, unknown> = {};
  for (const [name, fn] of Object.entries(repo)) {
    const rule: Guard = rules[name as keyof T] ?? "member";
    out[name] = async (...args: unknown[]) => {
      ensure(rule === "member" ? undefined : rule);
      return (fn as (...a: unknown[]) => unknown)(...args);
    };
  }
  return out as T;
}

const PersistedSchema = z.object({
  version: z.literal(1),
  data: z.object({
    settings: StoreSettingsSchema,
    products: z.array(ProductSchema),
    variants: z.array(VariantSchema),
    customers: z.array(CustomerSchema),
    orders: z.array(OrderSchema),
    payments: z.array(PaymentSchema),
  }),
});

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // acceso bloqueado (modo privado, iframes)
  }
}

const clone = <T>(value: T): T => structuredClone(value);
const sleep = (ms: number) =>
  ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve();

export function createMemoryRepos(
  options: MemoryReposOptions = {},
): MemoryRepos {
  const storage =
    options.storage === undefined ? defaultStorage() : options.storage;
  const latency = options.latencyMs ?? DEFAULT_LATENCY_MS;
  const now = options.now ?? (() => new Date());
  const seedFactory = options.seedFactory ?? createSeed;
  const newId = options.idFactory ?? (() => crypto.randomUUID());

  function load(): SeedData {
    try {
      const raw = storage?.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = PersistedSchema.safeParse(JSON.parse(raw));
        if (parsed.success) return parsed.data.data;
      }
    } catch {
      // JSON corrupto: se parte de la semilla
    }
    return seedFactory(now());
  }

  let state: SeedData = load();
  const staff = createMemoryStaff({
    storage,
    now,
    newId,
    sleep: () => sleep(latency),
    storeName: () => state.settings.storeName,
  });

  function persist(): void {
    try {
      storage?.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: 1, data: state }),
      );
    } catch {
      // cuota llena o storage bloqueado: la demo sigue en memoria
    }
  }

  /** Espera la latencia simulada y persiste tras mutaciones. */
  async function read<T>(fn: () => T): Promise<T> {
    await sleep(latency);
    return clone(fn());
  }
  async function write<T>(fn: () => T): Promise<T> {
    await sleep(latency);
    const result = fn();
    persist();
    return clone(result);
  }

  const find = <T extends { id: string }>(
    list: T[],
    id: string,
    entity: string,
  ): T => {
    const item = list.find((x) => x.id === id);
    if (!item) throw new NotFoundError(entity, id);
    return item;
  };

  const variantsOf = (productId: string) =>
    state.variants.filter((v) => v.productId === productId);

  function upsert<T extends { id: string }>(list: T[], item: T): void {
    const i = list.findIndex((x) => x.id === item.id);
    if (i === -1) list.push(item);
    else list[i] = item;
  }

  // ------------------------------------------------------------- Productos
  const products: Repositories["products"] = {
    list: () =>
      read(() =>
        [...state.products]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((product) => ({ product, variants: variantsOf(product.id) })),
      ),
    get: (id) =>
      read(() => {
        const product = find(state.products, id, "Producto");
        return { product, variants: variantsOf(id) };
      }),
    save: (input) =>
      write(() => {
        const product: Product = ProductSchema.parse(input.product);
        const variants: Variant[] = input.variants.map((v) =>
          VariantSchema.parse({ ...v, productId: product.id }),
        );
        const before = state.products.find((p) => p.id === product.id);
        const drafts = productActivity(before, product);
        for (const v of variants) {
          const old = state.variants.find((x) => x.id === v.id);
          drafts.push(...variantActivity(old, v, product.name));
        }
        upsert(state.products, product);
        for (const v of variants) upsert(state.variants, v);
        staff.log(drafts);
        return { product, variants: variantsOf(product.id) };
      }),
    updateStock: (variantId, stock) =>
      write(() => {
        const variant = find(state.variants, variantId, "Variante");
        const next = VariantSchema.parse({ ...variant, stock });
        const product = find(state.products, variant.productId, "Producto");
        upsert(state.variants, next);
        staff.log(variantActivity(variant, next, product.name));
        return next;
      }),
    renameCategory: (from, to) =>
      write(() => {
        const drafts: ActivityDraft[] = [];
        let updated = 0;
        for (const [i, p] of state.products.entries()) {
          if (p.category !== from) continue;
          const next = ProductSchema.parse({ ...p, category: to });
          if (next.category === p.category) continue;
          drafts.push(...productActivity(p, next));
          state.products[i] = next;
          updated++;
        }
        staff.log(drafts);
        return { updated };
      }),
    importCatalog: (plan) =>
      write(() => {
        // Se valida todo antes de tocar el estado: todo o nada.
        const newProducts = plan.products.map((p) => ProductSchema.parse(p));
        const newVariants = plan.variants.map((v) => VariantSchema.parse(v));
        const productIds = new Set([
          ...state.products.map((p) => p.id),
          ...newProducts.map((p) => p.id),
        ]);
        for (const v of newVariants) {
          if (!productIds.has(v.productId)) {
            throw new NotFoundError("Producto", v.productId);
          }
        }
        const ids = new Set(state.products.map((p) => p.id));
        const created = newProducts.filter((p) => !ids.has(p.id));
        const taken = new Set(state.variants.map((v) => v.id));
        const pairs = new Set(
          state.variants.map((v) => `${v.productId}|${v.size}|${v.color}`),
        );
        const addedVariants: Variant[] = [];
        for (const v of newVariants) {
          const pair = `${v.productId}|${v.size}|${v.color}`;
          if (taken.has(v.id) || pairs.has(pair)) continue;
          taken.add(v.id);
          pairs.add(pair);
          addedVariants.push(v);
        }
        state.products.push(...created);
        state.variants.push(...addedVariants);
        const result = {
          products: created.length,
          variants: addedVariants.length,
        };
        // Una sola entrada por importación (como import_catalog en 0012).
        staff.log([
          {
            action: "catalog.imported",
            entityType: "catalog",
            entityId: null,
            summary: null,
            details: result,
          },
        ]);
        return result;
      }),
  };

  // --------------------------------------------------------------- Clientes
  const findByPhoneSync = (phone: string) =>
    state.customers.find((c) => c.phone === phone) ?? null;

  const customers: Repositories["customers"] = {
    list: () =>
      read(() =>
        [...state.customers].sort((a, b) => a.name.localeCompare(b.name, "es")),
      ),
    get: (id) => read(() => find(state.customers, id, "Cliente")),
    findByPhone: (phone) =>
      read(() => findByPhoneSync(normalizePhone(phone) ?? phone)),
    save: (input) =>
      write(() => {
        const phone = normalizePhone(input.phone);
        if (!phone) throw new InvalidPhoneError();
        const existingPhone = findByPhoneSync(phone);
        if (existingPhone && existingPhone.id !== input.id) {
          throw new DuplicatePhoneError(existingPhone);
        }
        const previous = input.id
          ? state.customers.find((c) => c.id === input.id)
          : undefined;
        const customer: Customer = CustomerSchema.parse({
          ...input,
          phone,
          id: input.id ?? newId(),
          createdAt: previous?.createdAt ?? now().toISOString(),
        });
        upsert(state.customers, customer);
        return customer;
      }),
    importMany: (list) =>
      write(() => {
        const parsed = list.map((c) => CustomerSchema.parse(c));
        const phones = new Set(state.customers.map((c) => c.phone));
        const ids = new Set(state.customers.map((c) => c.id));
        const created: Customer[] = [];
        for (const c of parsed) {
          if (phones.has(c.phone) || ids.has(c.id)) continue;
          phones.add(c.phone);
          created.push(c);
        }
        state.customers.push(...created);
        return { created: created.length };
      }),
  };

  // ---------------------------------------------------------------- Pedidos
  const sortedOrders = (status?: Order["status"]) =>
    state.orders
      .filter((o) => !status || o.status === status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  function nextOrderNumber(): string {
    const max = state.orders.reduce(
      (acc, o) => Math.max(acc, Number(o.number.slice(1))),
      0,
    );
    return `#${String(max + 1).padStart(4, "0")}`;
  }

  /** Crea un pedido nuevo o, con `existing`, reemplaza esa consulta/cotización. */
  function placeOrder(input: CreateOrderInput, existing?: Order): Order {
    if (
      existing &&
      existing.status !== "inquiry" &&
      existing.status !== "quoted"
    ) {
      throw new OrderTransitionError({
        code: "invalid_transition",
        from: existing.status,
        to: input.status ?? "quoted",
      });
    }
    const customer = input.customerId
      ? find(state.customers, input.customerId, "Cliente")
      : undefined;
    const qty = input.items.reduce((acc, i) => acc + i.qty, 0);
    const wholesale = isWholesaleApplicable(qty, customer);
    const items = input.items.map((line) => {
      const variant = find(state.variants, line.variantId, "Variante");
      const product = find(state.products, variant.productId, "Producto");
      return {
        variantId: variant.id,
        snapshot: {
          productName: product.name,
          size: variant.size,
          color: variant.color,
          unitPrice: unitPrice(product, variant, wholesale),
        },
        qty: line.qty,
      };
    });
    const pricing = computePricing({
      lines: items.map((i) => ({
        unitPrice: i.snapshot.unitPrice,
        qty: i.qty,
      })),
      deliveryFee: input.deliveryFee,
      discount: input.discount,
    });
    const status = input.status ?? "quoted";
    const initialPayment = input.initialPayment;
    const alreadyPaid = existing?.paidAmount ?? 0;
    if (initialPayment && initialPayment.amount > pricing.total - alreadyPaid) {
      throw new InvalidPaymentError("El abono supera el total");
    }

    // Apartar / entregar al crear: se valida y descuenta el stock antes de guardar nada.
    const stockEffect =
      status === "reserved" || status === "delivered"
        ? planTransition(
            "quoted",
            status,
            items,
            Object.fromEntries(state.variants.map((v) => [v.id, v.stock])),
          )
        : undefined;
    if (stockEffect && !stockEffect.ok) {
      throw new OrderTransitionError(stockEffect.error);
    }

    const date = now();
    const stamp = date.toISOString();
    const orderId = existing?.id ?? newId();
    const order: Order = OrderSchema.parse({
      id: orderId,
      number: existing?.number ?? nextOrderNumber(),
      customerId: input.customerId,
      status,
      channel: input.channel,
      items,
      deliveryFee: pricing.deliveryFee,
      discount: pricing.discount,
      total: pricing.total,
      paidAmount: alreadyPaid + (initialPayment?.amount ?? 0),
      contactName: existing?.contactName,
      contactPhone: existing?.contactPhone,
      seenAt: existing?.seenAt,
      dueDate:
        status === "reserved"
          ? (input.dueDate ??
            new Date(
              date.getTime() +
                state.settings.reservationDays * 24 * 60 * 60_000,
            ).toISOString())
          : undefined,
      createdAt: existing?.createdAt ?? stamp,
      updatedAt: stamp,
      statusChangedAt:
        existing && existing.status === status
          ? existing.statusChangedAt
          : stamp,
    });
    const payment = initialPayment
      ? PaymentSchema.parse({
          id: newId(),
          orderId,
          amount: initialPayment.amount,
          method: initialPayment.method,
          createdAt: stamp,
        })
      : undefined;

    if (stockEffect?.ok) {
      for (const { variantId, delta } of stockEffect.effect.deltas) {
        find(state.variants, variantId, "Variante").stock += delta;
      }
    }
    if (existing) {
      state.orders[state.orders.findIndex((o) => o.id === existing.id)] = order;
    } else {
      state.orders.push(order);
    }
    if (payment) state.payments.push(payment);
    return order;
  }

  const orders: Repositories["orders"] = {
    list: (status) => read(() => sortedOrders(status)),
    get: (id) => read(() => find(state.orders, id, "Pedido")),
    create: (input) => write(() => placeOrder(input)),
    update: (orderId, input) =>
      write(() => placeOrder(input, find(state.orders, orderId, "Pedido"))),
    markSeen: (orderId) =>
      write(() => {
        const order = find(state.orders, orderId, "Pedido");
        // Ya vista: no se vuelve a escribir (ni cambia `updatedAt`).
        if (!order.seenAt) order.seenAt = now().toISOString();
        return order;
      }),
    setCustomer: (orderId, customerId) =>
      write(() => {
        const order = find(state.orders, orderId, "Pedido");
        find(state.customers, customerId, "Cliente");
        order.customerId = customerId;
        order.updatedAt = now().toISOString();
        return order;
      }),
    transition: (orderId, to) =>
      write(() => {
        const order = find(state.orders, orderId, "Pedido");
        const stockByVariant = Object.fromEntries(
          state.variants.map((v) => [v.id, v.stock]),
        );
        const plan = planTransition(
          order.status,
          to,
          order.items,
          stockByVariant,
        );
        if (!plan.ok) throw new OrderTransitionError(plan.error);

        for (const { variantId, delta } of plan.effect.deltas) {
          const variant = find(state.variants, variantId, "Variante");
          variant.stock += delta;
        }
        const stamp = now();
        order.status = to;
        order.statusChangedAt = stamp.toISOString();
        order.updatedAt = stamp.toISOString();
        if (to === "reserved") {
          const days = state.settings.reservationDays;
          order.dueDate = new Date(
            stamp.getTime() + days * 24 * 60 * 60_000,
          ).toISOString();
        }
        return order;
      }),
    listPayments: (orderId) =>
      read(() =>
        state.payments
          .filter((p) => p.orderId === orderId)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      ),
    addPayment: (orderId, input) =>
      write(() => {
        const order = find(state.orders, orderId, "Pedido");
        if (order.status === "cancelled") {
          throw new InvalidPaymentError("El pedido está cancelado");
        }
        if (input.amount > order.total - order.paidAmount) {
          throw new InvalidPaymentError("El abono supera el saldo");
        }
        const stamp = now().toISOString();
        const payment: Payment = PaymentSchema.parse({
          id: newId(),
          orderId,
          amount: input.amount,
          method: input.method,
          createdAt: stamp,
        });
        state.payments.push(payment);
        order.paidAmount += payment.amount;
        order.updatedAt = stamp;
        return order;
      }),
  };

  // -------------------------------------------------------- Ajustes/métricas
  const settings: Repositories["settings"] = {
    get: () => read(() => state.settings),
    update: (patch) =>
      write(() => {
        const before = state.settings;
        state.settings = StoreSettingsSchema.parse({
          ...state.settings,
          ...patch,
        });
        staff.log(settingsActivity(before, state.settings, "demo"));
        return state.settings;
      }),
  };

  const metrics: Repositories["metrics"] = {
    counts: () =>
      read(() => ({
        products: state.products.length,
        customers: state.customers.length,
        orders: state.orders.length,
      })),
    dashboard: () =>
      read(() =>
        computeDashboard({
          orders: state.orders,
          products: state.products,
          variants: state.variants,
          now: now(),
        }),
      ),
  };

  // -------------------------------------------------------- Catálogo público
  /** Ajustes del catálogo si el link existe y está activo; si no, `NotFoundError`. */
  function openCatalog(slug: string) {
    const s = state.settings;
    if (!s.catalogEnabled || !s.slug || s.slug !== slug) {
      throw new NotFoundError("Catálogo", slug);
    }
    return s;
  }

  const publicCatalog: Repositories["publicCatalog"] = {
    getCatalog: (slug) =>
      read(() => {
        const s = openCatalog(slug);
        const products: PublicProduct[] = [...state.products]
          .filter((p) => p.active)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            photoUrl: p.photoUrl,
            price: p.price,
            variants: variantsOf(p.id).map((v) => ({
              id: v.id,
              size: v.size,
              color: v.color,
              available: v.stock > 0,
            })),
          }));
        return {
          storeName: s.storeName,
          currency: s.currency,
          locale: s.locale,
          whatsappPhone: s.whatsappPhone,
          products,
        };
      }),
    submitRequest: (slug, input) =>
      write(() => {
        openCatalog(slug);
        const request: CatalogRequest = CatalogRequestSchema.parse(input);
        const phone = normalizePhone(request.phone);
        if (!phone) throw new InvalidPhoneError();
        // Campo trampa lleno = bot: se responde igual que si hubiera funcionado,
        // pero no se guarda nada.
        if (request.website.trim() !== "") {
          return { orderNumber: nextOrderNumber() };
        }

        // Límites por hora (los mismos que aplica la base): por teléfono y por tienda.
        const since = now().getTime() - 60 * 60_000;
        const recent = state.orders.filter(
          (o) => o.channel === "catalogo" && Date.parse(o.createdAt) > since,
        );
        if (
          recent.filter((o) => o.contactPhone === phone).length >=
          CATALOG_LIMITS.perPhonePerHour
        ) {
          throw new RateLimitError("phone");
        }
        if (recent.length >= CATALOG_LIMITS.perStorePerHour) {
          throw new RateLimitError("store");
        }

        const items = request.items.map((line) => {
          const variant = find(state.variants, line.variantId, "Variante");
          const product = find(state.products, variant.productId, "Producto");
          if (!product.active) throw new NotFoundError("Producto", product.id);
          return {
            variantId: variant.id,
            snapshot: {
              productName: product.name,
              size: variant.size,
              color: variant.color,
              // Precio de venta: el mayorista se aplica al cotizar.
              unitPrice: unitPrice(product, variant, false),
            },
            qty: line.packCount * CATALOG_PACK_UNITS[line.pack],
            pack: line.pack,
            packCount: line.packCount,
          };
        });
        const pricing = computePricing({
          lines: items.map((i) => ({
            unitPrice: i.snapshot.unitPrice,
            qty: i.qty,
          })),
        });
        const stamp = now().toISOString();
        const order: Order = OrderSchema.parse({
          id: newId(),
          number: nextOrderNumber(),
          // Si el teléfono ya es cliente se vincula; sus datos no se tocan.
          customerId: findByPhoneSync(phone)?.id,
          status: "inquiry",
          channel: "catalogo",
          items,
          deliveryFee: pricing.deliveryFee,
          discount: pricing.discount,
          total: pricing.total,
          paidAmount: 0,
          contactName: request.name,
          contactPhone: phone,
          createdAt: stamp,
          updatedAt: stamp,
          statusChangedAt: stamp,
        });
        state.orders.push(order);
        return { orderNumber: order.number };
      }),
  };

  const ensure = staff.ensure;
  return {
    products: guarded(products, ensure, {
      save: "catalog.manage",
      updateStock: "catalog.manage",
      importCatalog: "catalog.manage",
      renameCategory: "catalog.manage",
    }),
    customers: guarded(customers, ensure),
    orders: guarded(orders, ensure),
    settings: guarded(settings, ensure, { update: "settings.manage" }),
    metrics: guarded(metrics, ensure),
    // Sin sesión: el catálogo público no pasa por permisos.
    publicCatalog,
    staff: staff.staff,
    activity: staff.activity,
    setDemoRole: staff.setDemoRole,
    demoRole: staff.demoRole,
    reset: async () => {
      await sleep(latency);
      state = seedFactory(now());
      staff.reset();
      persist();
    },
  };
}
