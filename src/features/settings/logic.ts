import {
  CURRENCY_OPTIONS,
  MAX_RESERVATION_DAYS,
  MIN_RESERVATION_DAYS,
  type SettingsFormValues,
} from "../../domain/settings";
import { buildQuoteMessage } from "../../lib/whatsapp";
import { parseMoneyInput } from "../quote/logic";

/** Marcadores de la plantilla, con su significado (se muestran como chips). */
export const TEMPLATE_PLACEHOLDERS = [
  { key: "cliente", hint: "Nombre del cliente" },
  { key: "tienda", hint: "Nombre de la tienda" },
  { key: "items", hint: "Lista de prendas" },
  { key: "total", hint: "Total a pagar" },
  { key: "delivery", hint: "Costo de delivery" },
  { key: "descuento", hint: "Descuento aplicado" },
  { key: "apartado", hint: "Días de apartado" },
  { key: "pago", hint: "Datos de pago" },
] as const;

/** Lo que edita el formulario: campos de texto, el delivery se escribe en moneda. */
export type SettingsForm = Omit<SettingsFormValues, "reservationDays"> & {
  /** Texto del campo, ej. "60" o "60,50". */
  defaultDeliveryFee: string;
  reservationDays: number;
};

export type SettingsErrors = Partial<
  Record<"storeName" | "defaultDeliveryFee" | "reservationDays", string>
>;

export function localeForCurrency(code: string): string | undefined {
  return CURRENCY_OPTIONS.find((c) => c.code === code)?.locale;
}

/** Centavos → texto del campo ("60" o "60.5"), sin ceros de más. */
export function centsToInput(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

export function validateSettingsForm(
  form: SettingsForm,
):
  | { ok: true; value: SettingsFormValues & { defaultDeliveryFee: number } }
  | { ok: false; errors: SettingsErrors } {
  const errors: SettingsErrors = {};
  if (form.storeName.trim() === "") {
    errors.storeName = "Escribe el nombre de la tienda";
  }
  const fee = form.defaultDeliveryFee.trim();
  if (fee !== "" && !/^\d+([.,]\d{0,2})?$/.test(fee)) {
    errors.defaultDeliveryFee = "Escribe un monto válido, ej. 60";
  }
  if (
    !Number.isInteger(form.reservationDays) ||
    form.reservationDays < MIN_RESERVATION_DAYS ||
    form.reservationDays > MAX_RESERVATION_DAYS
  ) {
    errors.reservationDays = `Entre ${MIN_RESERVATION_DAYS} y ${MAX_RESERVATION_DAYS} días`;
  }
  const locale = localeForCurrency(form.currency);
  if (!locale) errors.storeName ??= "Moneda no disponible";
  if (Object.keys(errors).length > 0 || !locale) return { ok: false, errors };

  return {
    ok: true,
    value: {
      storeName: form.storeName.trim(),
      currency: form.currency,
      locale,
      defaultDeliveryFee: parseMoneyInput(fee),
      reservationDays: form.reservationDays,
      whatsappTemplate: form.whatsappTemplate,
      paymentInfo: form.paymentInfo.trim(),
    },
  };
}

/** Inserta `{key}` en la posición del cursor (o reemplaza la selección). */
export function insertPlaceholder(
  text: string,
  key: string,
  start: number,
  end: number,
): { text: string; cursor: number } {
  const token = `{${key}}`;
  const from = Math.max(0, Math.min(start, text.length));
  const to = Math.max(from, Math.min(end, text.length));
  return {
    text: text.slice(0, from) + token + text.slice(to),
    cursor: from + token.length,
  };
}

/** Vista previa de la plantilla con una cotización de ejemplo. */
export function previewTemplate(
  form: Pick<
    SettingsFormValues,
    | "whatsappTemplate"
    | "storeName"
    | "currency"
    | "locale"
    | "paymentInfo"
    | "reservationDays"
  >,
): string {
  return buildQuoteMessage({
    template: form.whatsappTemplate,
    storeName: form.storeName.trim() || "Tu tienda",
    customerName: "María Pérez",
    lines: [
      {
        name: "Jean mom fit",
        size: "M",
        color: "Azul",
        qty: 2,
        unitPrice: 85_000,
        lineTotal: 170_000,
      },
      {
        name: "Camiseta básica",
        size: "L",
        color: "Negro",
        qty: 1,
        unitPrice: 35_000,
        lineTotal: 35_000,
      },
    ],
    deliveryFee: 6_000,
    discount: 0,
    total: 211_000,
    currency: form.currency,
    locale: form.locale,
    reservationDays: form.reservationDays,
    paymentInfo: form.paymentInfo,
  });
}
