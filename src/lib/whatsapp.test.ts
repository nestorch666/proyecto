import { describe, expect, it } from "vitest";
import {
  buildBackInStockMessage,
  buildCatalogRequestMessage,
  buildInactiveMessage,
  buildOrderMessage,
  buildPaymentReminder,
  buildProductShareMessage,
  buildQuoteFollowUpMessage,
  buildQuoteMessage,
  buildWhatsAppUrl,
  type OrderMessageInput,
  type PaymentReminderInput,
  type QuoteMessageInput,
} from "./whatsapp";

const TEMPLATE =
  "Hola {cliente} 👋 Te comparto tu cotización de {tienda}:\n{items}\nTotal: {total}\n{apartado}\n{pago}\n¿Te la aparto?";

const base: QuoteMessageInput = {
  template: TEMPLATE,
  storeName: "Casa Urbana",
  customerName: "Andrea Cruz",
  lines: [
    {
      name: "Camisa de cuadros",
      size: "M",
      color: "Azul",
      qty: 2,
      unitPrice: 65000,
      lineTotal: 130000,
    },
    {
      name: "Jean & Co",
      size: "30",
      color: "Negro",
      qty: 1,
      unitPrice: 90000,
      lineTotal: 90000,
    },
  ],
  deliveryFee: 6000,
  discount: 0,
  total: 226000,
  currency: "USD",
  locale: "en-US",
};

describe("buildQuoteMessage", () => {
  it("arma saludo, prendas con talla/color/cantidad/precio, delivery y total", () => {
    const msg = buildQuoteMessage(base);
    expect(msg).toContain("Hola Andrea 👋");
    expect(msg).toContain("cotización de Casa Urbana");
    expect(msg).toContain(
      "• 2 × Camisa de cuadros (talla M, Azul) — $1,300.00",
    );
    expect(msg).toContain("• 1 × Jean & Co (talla 30, Negro) — $900.00");
    expect(msg).toContain("Delivery: $60.00");
    expect(msg).toContain("Total: *$2,260.00*");
    expect(msg).not.toMatch(/\{\w+\}/);
  });

  it("incluye descuento solo si existe", () => {
    expect(buildQuoteMessage(base)).not.toContain("Descuento");
    const msg = buildQuoteMessage({ ...base, discount: 5000, total: 221000 });
    expect(msg).toContain("Descuento: -$50.00");
  });

  it("agrega datos de apartado y de pago cuando están disponibles", () => {
    const msg = buildQuoteMessage({
      ...base,
      reservationDays: 7,
      paymentInfo: "Banpro 1234-5678\nA nombre de Casa Urbana",
    });
    expect(msg).toContain("Apartamos tus prendas por 7 días con un abono.");
    expect(msg).toContain("Datos de pago:\nBanpro 1234-5678");
    expect(buildQuoteMessage({ ...base, reservationDays: 1 })).toContain(
      "por 1 día con",
    );
  });

  it("sin cliente no deja espacios dobles en el saludo", () => {
    const msg = buildQuoteMessage({ ...base, customerName: undefined });
    expect(msg.startsWith("Hola 👋")).toBe(true);
  });

  it("sin apartado ni pago no deja líneas en blanco de más", () => {
    const msg = buildQuoteMessage({ ...base, reservationDays: undefined });
    expect(msg).not.toMatch(/\n\n/);
    expect(msg.endsWith("Total: *$2,260.00*\n¿Te la aparto?")).toBe(true);
  });

  it("deja intactos los marcadores desconocidos", () => {
    const msg = buildQuoteMessage({ ...base, template: "{otro} {tienda}" });
    expect(msg).toBe("{otro} Casa Urbana");
  });
});

describe("buildWhatsAppUrl", () => {
  const text = "Hola María 👋 Camisa & Jean: ¿Te la aparto?\nTotal: 100%";

  it("con cliente usa el teléfono normalizado a dígitos", () => {
    const url = buildWhatsAppUrl("Hola", "+505 8888-1234");
    expect(url).toBe("https://wa.me/50588881234?text=Hola");
    expect(buildWhatsAppUrl("Hola", "8888 1234")).toBe(
      "https://wa.me/50588881234?text=Hola",
    );
  });

  it("sin cliente o con teléfono inválido abre sin número", () => {
    expect(buildWhatsAppUrl("Hola")).toBe("https://wa.me/?text=Hola");
    expect(buildWhatsAppUrl("Hola", null)).toBe("https://wa.me/?text=Hola");
    expect(buildWhatsAppUrl("Hola", "abc")).toBe("https://wa.me/?text=Hola");
  });

  it("codifica acentos, emojis, & y saltos de línea; el texto vuelve intacto", () => {
    const url = buildWhatsAppUrl(text, "+50588881234");
    const encoded = url.split("?text=")[1];
    expect(encoded).toContain("Mar%C3%ADa");
    expect(encoded).toContain("%F0%9F%91%8B");
    expect(encoded).toContain("Camisa%20%26%20Jean");
    expect(encoded).toContain("%0A");
    expect(encoded).toContain("100%25");
    expect(encoded).not.toMatch(/[&\s]/);
    expect(decodeURIComponent(encoded)).toBe(text);
  });

  it("no revienta con surrogates sueltos", () => {
    expect(() => buildWhatsAppUrl("hola \uD83D")).not.toThrow();
    expect(() =>
      buildQuoteMessage({ ...base, storeName: "\uDC00" }),
    ).not.toThrow();
  });
});

describe("buildOrderMessage", () => {
  const order: OrderMessageInput = {
    orderNumber: "#0042",
    status: "reserved",
    storeName: "Casa Urbana",
    customerName: "Andrea Cruz",
    lines: base.lines,
    deliveryFee: 6000,
    discount: 0,
    total: 226000,
    paidAmount: 100000,
    dueDate: "2026-12-12T23:59:59.000Z",
    currency: "USD",
    locale: "en-US",
  };

  it("apartado: prendas, total, pagado, saldo y fecha límite", () => {
    const msg = buildOrderMessage(order);
    expect(msg).toContain("Hola Andrea 👋");
    expect(msg).toContain("pedido #0042 de Casa Urbana");
    expect(msg).toContain(
      "• 2 × Camisa de cuadros (talla M, Azul) — $1,300.00",
    );
    expect(msg).toContain("Delivery: $60.00");
    expect(msg).toContain("Total: *$2,260.00*");
    expect(msg).toContain("Pagado: $1,000.00");
    expect(msg).toContain("Saldo: *$1,260.00*");
    expect(msg).toContain("Fecha límite: 12 dic 2026");
  });

  it("otros estados no muestran pagos; entregado agradece", () => {
    const quoted = buildOrderMessage({ ...order, status: "quoted" });
    expect(quoted).not.toContain("Saldo");
    expect(quoted).not.toContain("Fecha límite");
    expect(buildOrderMessage({ ...order, status: "delivered" })).toContain(
      "¡Gracias por tu compra!",
    );
  });

  it("sin cliente no deja espacios dobles y el enlace se arma sin número", () => {
    const msg = buildOrderMessage({ ...order, customerName: undefined });
    expect(msg.startsWith("Hola 👋")).toBe(true);
    expect(buildWhatsAppUrl(msg)).toMatch(/^https:\/\/wa\.me\/\?text=Hola/);
  });
});

describe("buildPaymentReminder", () => {
  const input: PaymentReminderInput = {
    orderNumber: "#0042",
    storeName: "Casa & Moda",
    customerName: "María Pérez",
    total: 226000,
    paidAmount: 100000,
    dueDate: "2026-12-12T23:59:59.000Z",
    currency: "USD",
    locale: "en-US",
  };

  it("incluye pedido, total, pagado, saldo y fecha límite", () => {
    const msg = buildPaymentReminder(input);
    expect(msg).toContain(
      "Hola María 👋 Te escribimos de Casa & Moda por tu apartado #0042.",
    );
    expect(msg).toContain("Total: $2,260.00 · Pagado: $1,000.00");
    expect(msg).toContain("Saldo pendiente: *$1,260.00*");
    expect(msg).toContain("Fecha límite: 12 dic 2026.");
    expect(msg).toContain("¿Cuándo puedes completar tu pago? 🙌");
    expect(msg).not.toContain("venció");
  });

  it("vencido: cierre más firme y sin la pregunta cordial", () => {
    const msg = buildPaymentReminder({ ...input, overdue: true });
    expect(msg).toContain(
      "Tu apartado venció el 12 dic 2026. ¿Lo regularizamos?",
    );
    expect(msg).toContain("liberar las prendas");
    expect(msg).not.toContain("¿Cuándo puedes");
  });

  it("datos de pago solo si existen; sin cliente no deja espacio doble", () => {
    expect(buildPaymentReminder(input)).not.toContain("Datos de pago");
    expect(
      buildPaymentReminder({ ...input, paymentInfo: " Banpro 1234 " }),
    ).toContain("Datos de pago:\nBanpro 1234");
    expect(
      buildPaymentReminder({ ...input, customerName: undefined }).startsWith(
        "Hola 👋",
      ),
    ).toBe(true);
  });

  it("el enlace codifica acentos, emojis y & (el texto vuelve intacto)", () => {
    const msg = buildPaymentReminder(input);
    const url = buildWhatsAppUrl(msg, "+505 8888-1234");
    const encoded = url.split("?text=")[1];
    expect(url.startsWith("https://wa.me/50588881234?text=")).toBe(true);
    expect(encoded).toContain("Mar%C3%ADa");
    expect(encoded).toContain("%F0%9F%91%8B");
    expect(encoded).toContain("Casa%20%26%20Moda");
    expect(decodeURIComponent(encoded)).toBe(msg);
  });
});

describe("buildOrderMessage · datos de pago (7.1)", () => {
  const base = {
    orderNumber: "#0042",
    storeName: "Tienda",
    lines: [],
    deliveryFee: 0,
    discount: 0,
    total: 10_000,
    currency: "USD",
    locale: "es",
    paymentInfo: " BAC 123 ",
  } as const;

  it("los incluye solo en apartados con saldo", () => {
    const reserved = buildOrderMessage({
      ...base,
      status: "reserved",
      paidAmount: 2_000,
    });
    expect(reserved).toContain("Datos de pago:\nBAC 123");
    expect(
      buildOrderMessage({ ...base, status: "reserved", paidAmount: 10_000 }),
    ).not.toContain("Datos de pago");
    expect(
      buildOrderMessage({ ...base, status: "quoted", paidAmount: 0 }),
    ).not.toContain("Datos de pago");
  });
});

describe("buildCatalogRequestMessage (aviso a la tienda)", () => {
  const input = {
    orderNumber: "#0042",
    storeName: "Casa Urbana",
    customerName: "Ana María Pérez",
    lines: [
      {
        quantity: "2 docenas (24 u.)",
        name: "Jean Mom",
        size: "30",
        color: "Azul",
      },
      { quantity: "1 unidad", name: "Blusa Lino", size: "M", color: "Blanco" },
    ],
  };

  it("saluda a la tienda, se presenta con el primer nombre y lista las prendas", () => {
    expect(buildCatalogRequestMessage(input)).toBe(
      [
        "Hola Casa Urbana 👋 Soy Ana. Acabo de enviar la solicitud #0042 desde el catálogo:",
        "• 2 docenas (24 u.) de Jean Mom (talla 30, Azul)",
        "• 1 unidad de Blusa Lino (talla M, Blanco)",
        "¿Me confirman disponibilidad y precio? Gracias 🙌",
      ].join("\n"),
    );
  });

  it("no incluye precios ni totales", () => {
    expect(buildCatalogRequestMessage(input)).not.toMatch(/C\$|\$|Total/);
  });

  it("el enlace codifica acentos, emojis, & y saltos de línea", () => {
    const message = buildCatalogRequestMessage({
      ...input,
      storeName: "Moda & Ñandú",
    });
    const url = buildWhatsAppUrl(message, "+50588881234");
    expect(url.startsWith("https://wa.me/50588881234?text=")).toBe(true);
    const text = new URL(url).searchParams.get("text");
    expect(text).toBe(message);
    expect(url).toContain("%26"); // &
    expect(url).toContain("%0A"); // salto de línea
    expect(url).not.toContain(" ");
  });

  it("un emoji partido no rompe la codificación", () => {
    const broken = buildCatalogRequestMessage({
      ...input,
      customerName: "Ana\uD83D",
    });
    expect(() => buildWhatsAppUrl(broken, "+50588881234")).not.toThrow();
  });
});

describe("10.1 · buildProductShareMessage", () => {
  const input = {
    storeName: "Casa Urbana",
    productName: "Camisa de cuadros",
    price: 65000,
    currency: "NIO",
    locale: "es-NI",
    colors: [
      { color: "Azul", sizes: ["S", "M", "L"] },
      { color: "Rojo", sizes: ["M"] },
    ],
  };

  it("sin clienta: saludo genérico, precio de venta y tallas por color", () => {
    const msg = buildProductShareMessage(input);
    expect(msg).toBe(
      [
        "Mira esta prenda de Casa Urbana 👋",
        "*Camisa de cuadros* · C$650.00",
        "Azul: S, M, L",
        "Rojo: M",
        "¿Te la aparto? 😊",
      ].join("\n"),
    );
  });

  it("con clienta: la saluda por su primer nombre", () => {
    const msg = buildProductShareMessage({
      ...input,
      customerName: "  Andrea Cruz ",
    });
    expect(msg.split("\n")[0]).toBe(
      "Hola Andrea 👋 Mira esta prenda de Casa Urbana:",
    );
  });

  it("sin stock: avisa que está agotada y no pregunta por apartarla", () => {
    const msg = buildProductShareMessage({ ...input, colors: [] });
    expect(msg).toContain("Por ahora está agotada");
    expect(msg).not.toContain("¿Te la aparto?");
    expect(msg).not.toContain("Azul");
  });

  it("nunca menciona el precio mayorista ni el stock exacto", () => {
    const msg = buildProductShareMessage(input);
    expect(msg).not.toMatch(/mayorista|quedan|stock/i);
  });
});

describe("10.2 · buildBackInStockMessage", () => {
  const input = {
    storeName: "Casa Urbana",
    productName: "Camisa de cuadros",
    size: "L",
    color: "Azul",
  };
  it("con nombre: saluda por el primer nombre", () => {
    expect(
      buildBackInStockMessage({ ...input, customerName: " Ana Pérez " }),
    ).toBe(
      "Hola Ana 👋 Volvió la talla L (Azul) de Camisa de cuadros en Casa Urbana 🎉 ¿Te la aparto?",
    );
  });
  it("sin nombre: saludo genérico", () => {
    expect(buildBackInStockMessage(input)).toMatch(
      /^Hola 👋 Volvió la talla L/,
    );
  });
});

describe("10.3 · mensajes de seguimiento", () => {
  it("clienta inactiva: con nombre de pila y sin nombre", () => {
    expect(
      buildInactiveMessage({
        storeName: "Casa Urbana",
        customerName: " Ana Pérez ",
      }),
    ).toBe(
      "Hola Ana 👋 Hace tiempo no te vemos por Casa Urbana. Tenemos prendas nuevas, ¿te muestro? 😊",
    );
    expect(buildInactiveMessage({ storeName: "Casa Urbana" })).toMatch(
      /^Hola 👋 Hace tiempo/,
    );
  });
  it("cotización sin respuesta", () => {
    expect(
      buildQuoteFollowUpMessage({
        storeName: "Casa Urbana",
        customerName: "Luz",
      }),
    ).toBe(
      "Hola Luz 👋 ¿Pudiste ver la cotización que te envié de Casa Urbana? Si quieres, te aparto las prendas.",
    );
  });
});
