import type { StoreSettings } from "./schemas";

/** Plantilla de cotización por defecto (ver marcadores en `TEMPLATE_PLACEHOLDERS`). */
export const DEFAULT_WHATSAPP_TEMPLATE =
  "Hola {cliente} 👋 Te comparto tu cotización de {tienda}:\n{items}\nTotal: {total}\n{apartado}\n{pago}\n¿Te la aparto?";

/** Monedas disponibles por ahora; cada una fija el formato (`locale`). */
export const CURRENCY_OPTIONS = [
  { code: "NIO", label: "Córdoba (C$)", locale: "es-NI" },
  { code: "USD", label: "Dólar (US$)", locale: "es-US" },
] as const satisfies readonly {
  code: string;
  label: string;
  locale: string;
}[];

export type CurrencyCode = (typeof CURRENCY_OPTIONS)[number]["code"];

export const MIN_RESERVATION_DAYS = 1;
export const MAX_RESERVATION_DAYS = 30;

export type SettingsFormValues = Pick<
  StoreSettings,
  | "storeName"
  | "currency"
  | "locale"
  | "reservationDays"
  | "whatsappTemplate"
  | "paymentInfo"
  | "catalogEnabled"
  | "slug"
  | "whatsappPhone"
>;
