/** Lógica pura del acceso y alta de tienda (sin React ni red). */

export const OTP_LENGTH = 6;
export const RESEND_SECONDS = 30;
export const MAX_STORE_NAME = 80;
export const DEFAULT_TIMEZONE = "America/Managua";

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(raw));
}

/** Solo dígitos, máximo `OTP_LENGTH` (acepta pegar "123 456" o con guiones). */
export function sanitizeOtp(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, OTP_LENGTH);
}

export function isCompleteOtp(code: string): boolean {
  return new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code);
}

export function validateStoreName(raw: string): string | undefined {
  const name = raw.trim();
  if (name.length === 0) return "Escribe el nombre de tu tienda";
  if (name.length > MAX_STORE_NAME) return `Máximo ${MAX_STORE_NAME} letras`;
  return undefined;
}

/** Zona horaria del dispositivo; si el navegador no la informa, la de Nicaragua. */
export function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/** Mensaje en español para un error de Supabase Auth (mensajes en inglés de la API). */
export function authErrorMessage(error: {
  message?: string;
  status?: number;
  code?: string;
}): string {
  const text = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
  if (
    text.includes("rate limit") ||
    text.includes("over_email_send_rate_limit") ||
    error.status === 429
  ) {
    return "Pediste demasiados códigos. Espera unos minutos e inténtalo de nuevo.";
  }
  if (
    text.includes("expired") ||
    text.includes("invalid") ||
    text.includes("otp")
  ) {
    return "El código no es válido o ya venció. Pide uno nuevo.";
  }
  if (text.includes("failed to fetch") || text.includes("network")) {
    return "No hay conexión. Revisa tu internet e inténtalo de nuevo.";
  }
  return "No se pudo completar. Inténtalo de nuevo.";
}

/** Código de error de las funciones SQL (`message` = código) → texto para la persona. */
export function storeErrorMessage(error: { message?: string }): string {
  switch (error.message) {
    case "already_has_store":
      return "Esta cuenta ya tiene una tienda.";
    case "invalid_input":
      return "Revisa los datos de la tienda.";
    default:
      return "No se pudo crear la tienda. Inténtalo de nuevo.";
  }
}
