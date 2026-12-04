/**
 * Normaliza un teléfono a E.164 (ej. "+584141234567").
 * - "+58 414-123 4567" / "0058414…" → ya trae país.
 * - "0414 123 4567" o "414 123 4567" → se antepone `defaultCountryCode`.
 * Devuelve `null` si no parece un número válido (8–15 dígitos).
 */
export function normalizePhone(
  raw: string,
  defaultCountryCode = "505",
): string | null {
  const trimmed = raw.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (digits === "") return null;

  if (trimmed.startsWith("+")) {
    // ya internacional
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else {
    digits = digits.replace(/^0+/, "");
    const alreadyHasCountry =
      digits.startsWith(defaultCountryCode) && digits.length >= 11;
    if (!alreadyHasCountry) digits = defaultCountryCode + digits;
  }

  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0"))
    return null;
  return `+${digits}`;
}

/** Solo dígitos de un E.164, para `https://wa.me/<digitos>`. */
export function phoneDigits(e164: string): string {
  return e164.replace(/\D/g, "");
}
