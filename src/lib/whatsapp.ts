import { formatMoney } from "../domain/money";
import { formatDate } from "./format";
import { normalizePhone, phoneDigits } from "./phone";

export type MessageLine = {
  name: string;
  size: string;
  color: string;
  qty: number;
  /** Centavos por unidad. */
  unitPrice: number;
  /** Centavos de la línea (unitPrice × qty). */
  lineTotal: number;
};

export type QuoteMessageInput = {
  /** Plantilla de la tienda con marcadores: {cliente} {tienda} {items} {total} {delivery} {descuento} {apartado} {pago}. */
  template: string;
  storeName: string;
  customerName?: string;
  lines: readonly MessageLine[];
  /** Centavos. */
  deliveryFee: number;
  discount: number;
  total: number;
  currency: string;
  locale: string;
  /** Días que se aparta una prenda con abono; si falta, {apartado} queda vacío. */
  reservationDays?: number;
  /** Datos de pago de la tienda (cuenta, banco…); si falta, {pago} queda vacío. */
  paymentInfo?: string;
};

/** Reemplaza surrogates sueltos (rompen `encodeURIComponent`) por U+FFFD. */
function wellFormed(text: string): string {
  return text.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    "�",
  );
}

type Pricing = Pick<
  QuoteMessageInput,
  "lines" | "discount" | "deliveryFee" | "currency" | "locale"
>;

/** Prendas, descuento y delivery, una por línea (compartido por cotización y pedido). */
function formatItemLines(input: Pricing): string[] {
  const money = (cents: number) =>
    formatMoney(cents, { currency: input.currency, locale: input.locale });
  const lines = input.lines.map(
    (l) =>
      `• ${l.qty} × ${l.name} (talla ${l.size}, ${l.color}) — ${money(l.lineTotal)}`,
  );
  if (input.discount > 0) lines.push(`Descuento: -${money(input.discount)}`);
  if (input.deliveryFee > 0)
    lines.push(`Delivery: ${money(input.deliveryFee)}`);
  return lines;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/**
 * Arma el texto de la cotización a partir de la plantilla de la tienda.
 * Marcadores desconocidos se dejan tal cual; los vacíos no dejan huecos dobles.
 */
export function buildQuoteMessage(input: QuoteMessageInput): string {
  const money = (cents: number) =>
    formatMoney(cents, { currency: input.currency, locale: input.locale });

  const itemLines = formatItemLines(input);

  const reservation =
    input.reservationDays && input.reservationDays > 0
      ? `Apartamos tus prendas por ${input.reservationDays} ${input.reservationDays === 1 ? "día" : "días"} con un abono.`
      : "";
  const payment = input.paymentInfo?.trim()
    ? `Datos de pago:\n${input.paymentInfo.trim()}`
    : "";
  const customer = input.customerName ? firstName(input.customerName) : "";

  const values: Record<string, string> = {
    cliente: customer,
    tienda: input.storeName,
    items: itemLines.join("\n"),
    total: `*${money(input.total)}*`,
    delivery: money(input.deliveryFee),
    descuento: money(input.discount),
    apartado: reservation,
    pago: payment,
  };

  const fill = (line: string) =>
    line.replace(/ ?\{(\w+)\}/g, (match, key: string) => {
      if (!(key in values)) return match;
      const value = values[key];
      // Sin valor: quita también el espacio previo (ej. "Hola {cliente} 👋").
      if (value === "") return "";
      return match.startsWith(" ") ? ` ${value}` : value;
    });

  // Una línea con marcadores que quedó vacía se elimina (no deja huecos); las
  // líneas en blanco escritas a propósito en la plantilla se conservan.
  const text = input.template
    .split("\n")
    .flatMap((line) => {
      const filled = fill(line);
      return line.trim() !== "" && filled.trim() === "" ? [] : [filled];
    })
    .join("\n");

  return wellFormed(text.replace(/\n{3,}/g, "\n\n").trim());
}

/**
 * Enlace de WhatsApp. Con teléfono válido abre el chat del cliente; sin cliente
 * (o con un teléfono inválido) abre el selector de contactos con el texto listo.
 */
export function buildWhatsAppUrl(
  message: string,
  phone?: string | null,
): string {
  const text = encodeURIComponent(wellFormed(message));
  const e164 = phone ? normalizePhone(phone) : null;
  return e164
    ? `https://wa.me/${phoneDigits(e164)}?text=${text}`
    : `https://wa.me/?text=${text}`;
}

export type OrderMessageInput = Pricing & {
  /** Ej. "#0042". */
  orderNumber: string;
  status: "inquiry" | "quoted" | "reserved" | "delivered" | "cancelled";
  storeName: string;
  customerName?: string;
  total: number;
  paidAmount: number;
  /** ISO; se muestra solo en apartados. */
  dueDate?: string;
  /** Datos de pago; se incluyen solo en apartados con saldo pendiente. */
  paymentInfo?: string;
};

/** Resumen de un pedido existente para el cliente (texto fijo, no la plantilla de cotización). */
export function buildOrderMessage(input: OrderMessageInput): string {
  const money = (cents: number) =>
    formatMoney(cents, { currency: input.currency, locale: input.locale });
  const name = input.customerName ? firstName(input.customerName) : "";
  const greeting = `Hola${name ? ` ${name}` : ""} 👋 Te comparto el resumen de tu pedido ${input.orderNumber} de ${input.storeName}:`;

  const parts = [
    greeting,
    ...formatItemLines(input),
    `Total: *${money(input.total)}*`,
  ];
  if (input.status === "reserved") {
    const balance = Math.max(0, input.total - input.paidAmount);
    parts.push(`Pagado: ${money(input.paidAmount)}`);
    parts.push(`Saldo: *${money(balance)}*`);
    if (input.dueDate) parts.push(`Fecha límite: ${formatDate(input.dueDate)}`);
    const info = input.paymentInfo?.trim();
    if (balance > 0 && info) parts.push(`Datos de pago:\n${info}`);
  }
  if (input.status === "delivered") parts.push("¡Gracias por tu compra! 🙌");
  return wellFormed(parts.join("\n"));
}

export type PaymentReminderInput = {
  /** Ej. "#0042". */
  orderNumber: string;
  storeName: string;
  customerName?: string;
  total: number;
  paidAmount: number;
  /** ISO de la fecha límite del apartado. */
  dueDate?: string;
  /** El apartado ya venció: el cierre es más firme (siempre cordial). */
  overdue?: boolean;
  /** Datos de pago de la tienda; si faltan, no se incluyen. */
  paymentInfo?: string;
  currency: string;
  locale: string;
};

/** Mensaje de cobro de un apartado con saldo pendiente. */
export function buildPaymentReminder(input: PaymentReminderInput): string {
  const money = (cents: number) =>
    formatMoney(cents, { currency: input.currency, locale: input.locale });
  const name = input.customerName ? firstName(input.customerName) : "";
  const balance = Math.max(0, input.total - input.paidAmount);
  const due = input.dueDate ? formatDate(input.dueDate) : undefined;

  const parts = [
    `Hola${name ? ` ${name}` : ""} 👋 Te escribimos de ${input.storeName} por tu apartado ${input.orderNumber}.`,
    `Total: ${money(input.total)} · Pagado: ${money(input.paidAmount)}`,
    `Saldo pendiente: *${money(balance)}*`,
  ];
  if (input.overdue && due) {
    parts.push(
      `Tu apartado venció el ${due}. ¿Lo regularizamos? Si no, tendremos que liberar las prendas.`,
    );
  } else {
    if (due) parts.push(`Fecha límite: ${due}.`);
    parts.push("¿Cuándo puedes completar tu pago? 🙌");
  }
  const info = input.paymentInfo?.trim();
  if (info) parts.push(`Datos de pago:\n${info}`);
  return wellFormed(parts.join("\n"));
}

export type CatalogRequestMessageInput = {
  /** Ej. "#0042". */
  orderNumber: string;
  storeName: string;
  customerName: string;
  lines: ReadonlyArray<{
    /** Ej. "2 docenas (24 u.)". */
    quantity: string;
    name: string;
    size: string;
    color: string;
  }>;
};

/**
 * Aviso de la clienta a la tienda tras enviar su solicitud del catálogo.
 * Sin precios ni totales: la cotización la hace la tienda.
 */
export function buildCatalogRequestMessage(
  input: CatalogRequestMessageInput,
): string {
  const name = firstName(input.customerName);
  const lines = input.lines.map(
    (l) => `• ${l.quantity} de ${l.name} (talla ${l.size}, ${l.color})`,
  );
  return wellFormed(
    [
      `Hola ${input.storeName} 👋 Soy ${name}. Acabo de enviar la solicitud ${input.orderNumber} desde el catálogo:`,
      ...lines,
      "¿Me confirman disponibilidad y precio? Gracias 🙌",
    ].join("\n"),
  );
}

export type ProductShareMessageInput = {
  storeName: string;
  /** Si se conoce (cotizando para alguien), el mensaje la saluda por su nombre. */
  customerName?: string;
  productName: string;
  /** Precio de venta (minorista) en centavos; el mayorista nunca se comparte. */
  price: number;
  currency: string;
  locale: string;
  /** Solo lo que hay en stock: color → tallas (ya ordenadas). */
  colors: ReadonlyArray<{ color: string; sizes: readonly string[] }>;
};

/** Mensaje para compartir una prenda (junto a su foto) con una clienta. */
export function buildProductShareMessage(
  input: ProductShareMessageInput,
): string {
  const name = input.customerName?.trim();
  const intro = name
    ? `Hola ${firstName(name)} 👋 Mira esta prenda de ${input.storeName}:`
    : `Mira esta prenda de ${input.storeName} 👋`;
  const price = formatMoney(input.price, {
    currency: input.currency,
    locale: input.locale,
  });
  const lines = [intro, `*${input.productName}* · ${price}`];
  if (input.colors.length === 0) {
    lines.push("Por ahora está agotada. Si quieres, te aviso cuando vuelva 🙌");
  } else {
    for (const c of input.colors) {
      lines.push(`${c.color}: ${c.sizes.join(", ")}`);
    }
    lines.push("¿Te la aparto? 😊");
  }
  return wellFormed(lines.join("\n"));
}

export type BackInStockMessageInput = {
  storeName: string;
  /** Si no hay nombre, el saludo queda genérico. */
  customerName?: string;
  productName: string;
  size: string;
  color: string;
};

/** Aviso a quien preguntó por una talla agotada: ya volvió. */
export function buildBackInStockMessage(
  input: BackInStockMessageInput,
): string {
  const name = input.customerName?.trim();
  const hello = name ? `Hola ${firstName(name)} 👋` : "Hola 👋";
  return wellFormed(
    `${hello} Volvió la talla ${input.size} (${input.color}) de ${input.productName} en ${input.storeName} 🎉 ¿Te la aparto?`,
  );
}

type FollowUpMessageInput = { storeName: string; customerName?: string };

const greeting = (customerName?: string) => {
  const name = customerName?.trim();
  return name ? `Hola ${firstName(name)} 👋` : "Hola 👋";
};

/** Para una clienta que lleva tiempo sin comprar. */
export function buildInactiveMessage(input: FollowUpMessageInput): string {
  return wellFormed(
    `${greeting(input.customerName)} Hace tiempo no te vemos por ${input.storeName}. Tenemos prendas nuevas, ¿te muestro? 😊`,
  );
}

/** Para quien preguntó o recibió una cotización y no respondió. */
export function buildQuoteFollowUpMessage(input: FollowUpMessageInput): string {
  return wellFormed(
    `${greeting(input.customerName)} ¿Pudiste ver la cotización que te envié de ${input.storeName}? Si quieres, te aparto las prendas.`,
  );
}
