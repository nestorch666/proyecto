import {
  computePricing,
  isWholesaleApplicable,
  unitPrice,
} from "../../domain/pricing";
import type {
  Customer,
  Order,
  OrderChannel,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentMethod,
  Product,
  StoreSettings,
  Variant,
} from "../../domain/schemas";
import { DEFAULT_WHATSAPP_TEMPLATE } from "../../domain/settings";

/**
 * Datos de prueba: tienda de ropa casual/urbana en Nicaragua.
 * Montos en centavos de córdoba (C$ 350 = 35000). Fechas relativas a `now`,
 * así el seed es determinista para un mismo `now` y siempre tiene pedidos "de hoy".
 */
export type SeedData = {
  settings: StoreSettings;
  products: Product[];
  variants: Variant[];
  customers: Customer[];
  orders: Order[];
  payments: Payment[];
};

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

export const SEED_SETTINGS: StoreSettings = {
  storeName: "Casa Urbana",
  currency: "NIO",
  locale: "es-NI",
  defaultDeliveryFee: 6_000, // C$ 60 dentro de Managua
  whatsappTemplate: DEFAULT_WHATSAPP_TEMPLATE,
  reservationDays: 7,
  paymentInfo:
    "Transferencia a Casa Urbana\nBAC cuenta 3012-4455-66 (C$)\nPago móvil: 8888-0000",
  // La demo trae el catálogo público activo para poder probarlo en /c/tienda-demo.
  catalogEnabled: true,
  slug: "tienda-demo",
  whatsappPhone: "+50588880000",
};

// ---------------------------------------------------------------- Productos

type ProductSpec = {
  slug: string;
  name: string;
  category: string;
  price: number;
  wholesalePrice: number;
  sizes: string[];
  colors: string[];
  /** Stock por defecto, variado de forma determinista. */
  baseStock: number;
};

const PRODUCT_SPECS: ProductSpec[] = [
  {
    slug: "camiseta",
    name: "Camiseta oversize básica",
    category: "Camisetas",
    price: 35_000,
    wholesalePrice: 26_000,
    sizes: ["S", "M", "L", "XL"],
    colors: ["Negro", "Blanco"],
    baseStock: 6,
  },
  {
    slug: "jean",
    name: "Jean mom fit",
    category: "Jeans",
    price: 95_000,
    wholesalePrice: 75_000,
    sizes: ["28", "30", "32", "34"],
    colors: ["Azul", "Negro"],
    baseStock: 4,
  },
  {
    slug: "blusa",
    name: "Blusa de lino",
    category: "Blusas",
    price: 52_000,
    wholesalePrice: 40_000,
    sizes: ["S", "M", "L"],
    colors: ["Beige", "Verde"],
    baseStock: 4,
  },
  {
    slug: "vestido",
    name: "Vestido midi floral",
    category: "Vestidos",
    price: 78_000,
    wholesalePrice: 62_000,
    sizes: ["S", "M", "L"],
    colors: ["Floral", "Negro"],
    baseStock: 3,
  },
  {
    slug: "short",
    name: "Short de jean",
    category: "Shorts",
    price: 48_000,
    wholesalePrice: 37_000,
    sizes: ["28", "30", "32"],
    colors: ["Azul", "Negro"],
    baseStock: 5,
  },
  {
    slug: "hoodie",
    name: "Hoodie urbano",
    category: "Hoodies",
    price: 89_000,
    wholesalePrice: 70_000,
    sizes: ["M", "L", "XL"],
    colors: ["Gris", "Negro"],
    baseStock: 4,
  },
  {
    slug: "conjunto",
    name: "Conjunto deportivo",
    category: "Conjuntos",
    price: 110_000,
    wholesalePrice: 88_000,
    sizes: ["S", "M", "L"],
    colors: ["Negro", "Vino"],
    baseStock: 3,
  },
  {
    slug: "falda",
    name: "Falda cargo",
    category: "Faldas",
    price: 62_000,
    wholesalePrice: 48_000,
    sizes: ["S", "M", "L"],
    colors: ["Caqui", "Negro"],
    baseStock: 4,
  },
  {
    slug: "camisa",
    name: "Camisa de cuadros",
    category: "Camisas",
    price: 65_000,
    wholesalePrice: 52_000,
    sizes: ["M", "L", "XL"],
    colors: ["Rojo", "Azul"],
    baseStock: 5,
  },
];

/** Variantes agotadas (stock 0) y de última unidad (stock 1), para probar alertas. */
const STOCK_OVERRIDES: Record<string, number> = {
  "jean|30|Negro": 0,
  "hoodie|L|Gris": 0,
  "vestido|S|Floral": 0,
  "camiseta|L|Negro": 1,
  "blusa|M|Beige": 1,
  "conjunto|M|Vino": 1,
  "falda|S|Caqui": 1,
  "camisa|L|Azul": 1,
};

/** Talla 34 de jean: precio especial por tela adicional. */
const PRICE_OVERRIDES: Record<string, number> = {
  "jean|34|Azul": 98_000,
  "jean|34|Negro": 98_000,
};

const variantKey = (slug: string, size: string, color: string) =>
  `${slug}|${size}|${color}`;
const variantId = (slug: string, size: string, color: string) =>
  `var_${slug}_${size}_${color.toLowerCase()}`;

// ------------------------------------------------------------------ Clientes

type CustomerSpec = Omit<Customer, "createdAt"> & { createdDaysAgo: number };

const CUSTOMER_SPECS: CustomerSpec[] = [
  {
    id: "cus_01",
    name: "María José Calero",
    phone: "+50588214567",
    usualSize: "M",
    tags: ["minorista", "frecuente"],
    notes:
      "Envío: Altamira, de Plaza Inter 2 c. al lago. Casa azul, portón negro.",
    createdDaysAgo: 90,
  },
  {
    id: "cus_02",
    name: "Daniela Reyes",
    phone: "+50587345612",
    usualSize: "S",
    tags: ["minorista"],
    notes:
      "Envío: Bello Horizonte, del Colegio Salesiano 1 c. abajo. Entregar por la tarde.",
    createdDaysAgo: 60,
  },
  {
    id: "cus_03",
    name: "Lucía Altamirano",
    phone: "+50585671234",
    usualSize: "M",
    tags: ["minorista", "vip"],
    notes:
      "Envío: Residencial Las Colinas, casa 12. Llamar al llegar al portón.",
    createdDaysAgo: 120,
  },
  {
    id: "cus_04",
    name: "Karla Obando",
    phone: "+50588990011",
    tags: ["mayorista"],
    notes:
      "Revende en el Mercado Oriental, pabellón 3. Retira en tienda y paga por transferencia.",
    createdDaysAgo: 150,
  },
  {
    id: "cus_05",
    name: "Boutique Estilo Granada (Yessenia Mejía)",
    phone: "+50582456789",
    tags: ["mayorista", "frecuente"],
    notes:
      "Envío por transportista a Granada, frente a la Catedral. Pago por adelantado.",
    createdDaysAgo: 110,
  },
  {
    id: "cus_06",
    name: "Jairo Mendoza",
    phone: "+50587788990",
    usualSize: "L",
    tags: ["minorista"],
    notes: "Entrega en el parqueo de Metrocentro, Managua.",
    createdDaysAgo: 45,
  },
  {
    id: "cus_07",
    name: "Fátima Sandoval",
    phone: "+50581234098",
    usualSize: "S",
    tags: ["minorista", "frecuente"],
    notes: "Masaya, del parque central 2 c. al sur. Envío por encomienda.",
    createdDaysAgo: 80,
  },
  {
    id: "cus_08",
    name: "Roberto Zeledón",
    phone: "+50588017766",
    tags: ["mayorista"],
    notes:
      "León, de la Catedral 1 c. al norte. Compra para su tienda del centro.",
    createdDaysAgo: 70,
  },
  {
    id: "cus_09",
    name: "Andrea Cruz",
    phone: "+50586123490",
    usualSize: "S",
    tags: ["minorista"],
    notes: "Envío: Ciudad Jardín, de la parada 2 c. al lago.",
    createdDaysAgo: 30,
  },
  {
    id: "cus_10",
    name: "Marlon Pérez",
    phone: "+50584456677",
    usualSize: "XL",
    tags: ["minorista"],
    notes: "Sin dirección fija; retira en tienda.",
    createdDaysAgo: 20,
  },
  {
    id: "cus_11",
    name: "Moda Estelí (Scarleth Rizo)",
    phone: "+50587009988",
    tags: ["mayorista", "vip"],
    notes:
      "Estelí, del Parque Infantil 1 c. arriba. Se envía por bus interlocal desde la terminal Mayoreo, Managua.",
    createdDaysAgo: 140,
  },
  {
    id: "cus_12",
    name: "Gabriela Úbeda",
    phone: "+50588441122",
    usualSize: "M",
    tags: ["minorista", "frecuente"],
    notes: "Carretera a Masaya km 7, frente a la gasolinera. Portón gris.",
    createdDaysAgo: 55,
  },
];

// ------------------------------------------------------------------- Pedidos

type PaymentSpec = {
  /** Centavos, o "rest" = lo que falta para completar el total. */
  amount: number | "rest";
  method: PaymentMethod;
  minutesAgo: number;
};

type OrderSpec = {
  customerId: string;
  status: OrderStatus;
  channel: OrderChannel;
  /** [productSlug, talla, color, cantidad] */
  items: [string, string, string, number][];
  deliveryFee: number;
  discount?: number;
  createdMinutesAgo: number;
  changedMinutesAgo: number;
  /** Días hasta el vencimiento (solo apartados). */
  dueInDays?: number;
  payments?: PaymentSpec[];
};

const ORDER_SPECS: OrderSpec[] = [
  {
    customerId: "cus_04",
    status: "delivered",
    channel: "whatsapp",
    items: [
      ["camiseta", "M", "Negro", 3],
      ["camiseta", "L", "Blanco", 3],
      ["hoodie", "L", "Negro", 2],
    ],
    deliveryFee: 0,
    createdMinutesAgo: 21 * 1440,
    changedMinutesAgo: 19 * 1440,
    payments: [
      { amount: "rest", method: "transferencia", minutesAgo: 19 * 1440 },
    ],
  },
  {
    customerId: "cus_01",
    status: "delivered",
    channel: "whatsapp",
    items: [
      ["vestido", "M", "Floral", 1],
      ["blusa", "M", "Verde", 1],
    ],
    deliveryFee: 6_000,
    createdMinutesAgo: 16 * 1440,
    changedMinutesAgo: 15 * 1440,
    payments: [{ amount: "rest", method: "efectivo", minutesAgo: 15 * 1440 }],
  },
  {
    customerId: "cus_07",
    status: "delivered",
    channel: "instagram",
    items: [["jean", "30", "Azul", 1]],
    deliveryFee: 10_000,
    createdMinutesAgo: 12 * 1440,
    changedMinutesAgo: 10 * 1440,
    payments: [
      { amount: "rest", method: "transferencia", minutesAgo: 11 * 1440 },
    ],
  },
  {
    customerId: "cus_08",
    status: "delivered",
    channel: "whatsapp",
    items: [
      ["falda", "M", "Caqui", 2],
      ["camisa", "L", "Rojo", 2],
      ["short", "30", "Azul", 2],
    ],
    deliveryFee: 10_000,
    discount: 15_000,
    createdMinutesAgo: 9 * 1440,
    changedMinutesAgo: 7 * 1440,
    payments: [
      { amount: 100_000, method: "transferencia", minutesAgo: 9 * 1440 },
      { amount: "rest", method: "transferencia", minutesAgo: 7 * 1440 },
    ],
  },
  {
    customerId: "cus_03",
    status: "delivered",
    channel: "tienda",
    items: [
      ["hoodie", "M", "Negro", 1],
      ["camiseta", "S", "Blanco", 1],
    ],
    deliveryFee: 0,
    discount: 5_000,
    createdMinutesAgo: 6 * 1440,
    changedMinutesAgo: 6 * 1440,
    payments: [{ amount: "rest", method: "efectivo", minutesAgo: 6 * 1440 }],
  },
  {
    customerId: "cus_09",
    status: "cancelled",
    channel: "instagram",
    items: [["vestido", "S", "Negro", 1]],
    deliveryFee: 6_000,
    createdMinutesAgo: 8 * 1440,
    changedMinutesAgo: 7 * 1440,
  },
  {
    customerId: "cus_06",
    status: "cancelled",
    channel: "whatsapp",
    items: [
      ["jean", "32", "Negro", 1],
      ["camisa", "M", "Azul", 1],
    ],
    deliveryFee: 6_000,
    createdMinutesAgo: 5 * 1440,
    changedMinutesAgo: 4 * 1440,
  },
  {
    customerId: "cus_05",
    status: "reserved",
    channel: "whatsapp",
    items: [
      ["blusa", "S", "Beige", 2],
      ["blusa", "M", "Verde", 2],
      ["vestido", "L", "Floral", 2],
    ],
    deliveryFee: 12_000,
    createdMinutesAgo: 5 * 1440,
    changedMinutesAgo: 5 * 1440,
    dueInDays: -1,
    payments: [
      { amount: 150_000, method: "transferencia", minutesAgo: 5 * 1440 },
    ],
  },
  {
    customerId: "cus_02",
    status: "reserved",
    channel: "whatsapp",
    items: [
      ["jean", "28", "Azul", 1],
      ["camiseta", "S", "Negro", 1],
    ],
    deliveryFee: 6_000,
    createdMinutesAgo: 4 * 1440,
    changedMinutesAgo: 4 * 1440,
    dueInDays: 2,
    payments: [{ amount: 40_000, method: "efectivo", minutesAgo: 4 * 1440 }],
  },
  {
    customerId: "cus_10",
    status: "reserved",
    channel: "tienda",
    items: [["hoodie", "XL", "Gris", 1]],
    deliveryFee: 0,
    createdMinutesAgo: 3 * 1440,
    changedMinutesAgo: 3 * 1440,
    dueInDays: 4,
    payments: [{ amount: 30_000, method: "efectivo", minutesAgo: 3 * 1440 }],
  },
  {
    customerId: "cus_11",
    status: "reserved",
    channel: "whatsapp",
    items: [
      ["conjunto", "M", "Vino", 2],
      ["conjunto", "L", "Negro", 2],
      ["falda", "L", "Negro", 2],
    ],
    deliveryFee: 15_000,
    createdMinutesAgo: 2 * 1440,
    changedMinutesAgo: 2 * 1440,
    dueInDays: 5,
    payments: [
      { amount: 120_000, method: "transferencia", minutesAgo: 2 * 1440 },
      { amount: 80_000, method: "transferencia", minutesAgo: 1 * 1440 },
    ],
  },
  {
    customerId: "cus_07",
    status: "reserved",
    channel: "instagram",
    items: [
      ["camisa", "M", "Rojo", 1],
      ["short", "28", "Negro", 1],
      ["blusa", "L", "Beige", 1],
    ],
    deliveryFee: 10_000,
    createdMinutesAgo: 1 * 1440,
    changedMinutesAgo: 1 * 1440,
    dueInDays: 6,
    payments: [
      { amount: 60_000, method: "transferencia", minutesAgo: 1 * 1440 },
    ],
  },
  {
    customerId: "cus_03",
    status: "reserved",
    channel: "whatsapp",
    items: [["vestido", "M", "Negro", 1]],
    deliveryFee: 6_000,
    createdMinutesAgo: 70,
    changedMinutesAgo: 70,
    dueInDays: 7,
    payments: [{ amount: 20_000, method: "transferencia", minutesAgo: 65 }],
  },
  {
    customerId: "cus_12",
    status: "delivered",
    channel: "facebook",
    items: [["conjunto", "S", "Negro", 1]],
    deliveryFee: 6_000,
    createdMinutesAgo: 2 * 1440,
    changedMinutesAgo: 90,
    payments: [
      { amount: 50_000, method: "transferencia", minutesAgo: 2 * 1440 },
      { amount: "rest", method: "efectivo", minutesAgo: 90 },
    ],
  },
  {
    customerId: "cus_06",
    status: "quoted",
    channel: "whatsapp",
    items: [
      ["camiseta", "L", "Negro", 1],
      ["jean", "32", "Azul", 1],
    ],
    deliveryFee: 6_000,
    createdMinutesAgo: 2 * 1440,
    changedMinutesAgo: 2 * 1440,
  },
  {
    customerId: "cus_12",
    status: "quoted",
    channel: "instagram",
    items: [["hoodie", "L", "Negro", 1]],
    deliveryFee: 6_000,
    createdMinutesAgo: 1 * 1440,
    changedMinutesAgo: 1 * 1440,
  },
  {
    customerId: "cus_01",
    status: "quoted",
    channel: "whatsapp",
    items: [
      ["falda", "M", "Negro", 1],
      ["blusa", "M", "Beige", 1],
    ],
    deliveryFee: 6_000,
    createdMinutesAgo: 45,
    changedMinutesAgo: 45,
  },
  {
    customerId: "cus_04",
    status: "quoted",
    channel: "whatsapp",
    items: [
      ["camiseta", "XL", "Negro", 3],
      ["camiseta", "XL", "Blanco", 3],
    ],
    deliveryFee: 0,
    createdMinutesAgo: 25,
    changedMinutesAgo: 25,
  },
  {
    customerId: "cus_09",
    status: "inquiry",
    channel: "instagram",
    items: [["short", "30", "Negro", 1]],
    deliveryFee: 0,
    createdMinutesAgo: 1 * 1440,
    changedMinutesAgo: 1 * 1440,
  },
  {
    customerId: "cus_10",
    status: "inquiry",
    channel: "facebook",
    items: [["camisa", "XL", "Azul", 1]],
    deliveryFee: 0,
    createdMinutesAgo: 10,
    changedMinutesAgo: 10,
  },
  {
    customerId: "cus_02",
    status: "inquiry",
    channel: "instagram",
    items: [["conjunto", "S", "Vino", 1]],
    deliveryFee: 0,
    createdMinutesAgo: 2 * 1440,
    changedMinutesAgo: 2 * 1440,
  },
];

// -------------------------------------------------------------------- Armado

/** Construye el seed. `now` fija el "ahora" (por defecto, la hora actual). */
export function createSeed(now: Date = new Date()): SeedData {
  const at = (minutesAgo: number) =>
    new Date(now.getTime() - minutesAgo * MIN).toISOString();

  const products: Product[] = PRODUCT_SPECS.map((p, i) => ({
    id: `prd_${p.slug}`,
    name: p.name,
    category: p.category,
    photoUrl: `/demo/${p.slug}.svg`,
    price: p.price,
    wholesalePrice: p.wholesalePrice,
    active: true,
    createdAt: at((PRODUCT_SPECS.length - i) * 7 * 1440),
  }));

  const variants: Variant[] = [];
  for (const p of PRODUCT_SPECS) {
    let n = 0;
    for (const size of p.sizes) {
      for (const color of p.colors) {
        const key = variantKey(p.slug, size, color);
        const variant: Variant = {
          id: variantId(p.slug, size, color),
          productId: `prd_${p.slug}`,
          size,
          color,
          stock: STOCK_OVERRIDES[key] ?? p.baseStock + ((n * 5) % 7),
        };
        const override = PRICE_OVERRIDES[key];
        if (override !== undefined) variant.priceOverride = override;
        variants.push(variant);
        n++;
      }
    }
  }

  const customers: Customer[] = CUSTOMER_SPECS.map(
    ({ createdDaysAgo, ...c }) => ({
      ...c,
      createdAt: at(createdDaysAgo * 1440),
    }),
  );

  const productById = new Map(products.map((p) => [p.id, p]));
  const variantByKey = new Map(
    PRODUCT_SPECS.flatMap((p) =>
      variants
        .filter((v) => v.productId === `prd_${p.slug}`)
        .map((v) => [variantKey(p.slug, v.size, v.color), v] as const),
    ),
  );
  const customerById = new Map(customers.map((c) => [c.id, c]));

  // Numeración correlativa por fecha de creación (más antiguo = #0001).
  const specs = [...ORDER_SPECS]
    .map((spec, index) => ({ spec, index }))
    .sort(
      (a, b) =>
        b.spec.createdMinutesAgo - a.spec.createdMinutesAgo ||
        a.index - b.index,
    );

  const orders: Order[] = [];
  const payments: Payment[] = [];

  specs.forEach(({ spec }, i) => {
    const number = `#${String(i + 1).padStart(4, "0")}`;
    const id = `ord_${String(i + 1).padStart(2, "0")}`;
    const customer = customerById.get(spec.customerId);
    const qty = spec.items.reduce((acc, it) => acc + it[3], 0);
    const wholesale = isWholesaleApplicable(qty, customer);

    const items: OrderItem[] = spec.items.map(([slug, size, color, q]) => {
      const variant = variantByKey.get(variantKey(slug, size, color));
      const product = productById.get(`prd_${slug}`);
      if (!variant || !product) {
        throw new Error(`Seed: variante inexistente ${slug}|${size}|${color}`);
      }
      return {
        variantId: variant.id,
        snapshot: {
          productName: product.name,
          size,
          color,
          unitPrice: unitPrice(product, variant, wholesale),
        },
        qty: q,
      };
    });

    const pricing = computePricing({
      lines: items.map((it) => ({
        unitPrice: it.snapshot.unitPrice,
        qty: it.qty,
      })),
      deliveryFee: spec.deliveryFee,
      discount: { type: "amount", value: spec.discount ?? 0 },
    });

    let paid = 0;
    for (const [pi, p] of (spec.payments ?? []).entries()) {
      const amount = p.amount === "rest" ? pricing.total - paid : p.amount;
      paid += amount;
      payments.push({
        id: `pay_${id}_${pi + 1}`,
        orderId: id,
        amount,
        method: p.method,
        createdAt: at(p.minutesAgo),
      });
    }

    const order: Order = {
      id,
      number,
      customerId: spec.customerId,
      status: spec.status,
      channel: spec.channel,
      items,
      deliveryFee: pricing.deliveryFee,
      discount: pricing.discount,
      total: pricing.total,
      paidAmount: paid,
      createdAt: at(spec.createdMinutesAgo),
      updatedAt: at(spec.changedMinutesAgo),
      statusChangedAt: at(spec.changedMinutesAgo),
    };
    if (spec.dueInDays !== undefined) {
      order.dueDate = new Date(
        now.getTime() + spec.dueInDays * DAY,
      ).toISOString();
    }
    orders.push(order);
  });

  return {
    settings: { ...SEED_SETTINGS },
    products,
    variants,
    customers,
    orders,
    payments,
  };
}
