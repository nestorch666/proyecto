/** Aritmética de dinero en centavos (enteros). Nunca usar floats para montos. */

export type MoneyFormatOptions = {
  currency: string;
  locale: string;
};

const DEFAULT_FORMAT: MoneyFormatOptions = { currency: "USD", locale: "es" };

function assertCents(value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(
      `Monto inválido (se esperaban centavos enteros): ${value}`,
    );
  }
}

/** Convierte un monto decimal (ej. 12.5 o "12,50") a centavos enteros. */
export function toCents(amount: number | string): number {
  const value =
    typeof amount === "number"
      ? amount
      : Number(amount.trim().replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(value)) {
    throw new RangeError(`Monto inválido: ${amount}`);
  }
  // Desplazar el exponente en texto evita 1.005 * 100 = 100.49999…
  const abs = Math.abs(value);
  const text = String(abs);
  const shifted = text.includes("e") ? abs * 100 : Number(`${text}e2`);
  return Math.round(shifted) * Math.sign(value);
}

/** Suma de montos en centavos. */
export function sumCents(values: readonly number[]): number {
  let total = 0;
  for (const v of values) {
    assertCents(v);
    total += v;
  }
  return total;
}

/** Cantidad × precio unitario, en centavos. */
export function multiplyCents(unitCents: number, qty: number): number {
  assertCents(unitCents);
  if (!Number.isInteger(qty)) {
    throw new RangeError(`Cantidad inválida: ${qty}`);
  }
  return unitCents * qty;
}

/**
 * Porcentaje de un monto, redondeado al centavo más cercano (mitades hacia arriba).
 * Admite hasta 2 decimales en el porcentaje (ej. 12.5). Usa aritmética entera.
 */
export function percentOf(cents: number, percent: number): number {
  assertCents(cents);
  const basisPoints = Math.round(percent * 100);
  return Math.round((cents * basisPoints) / 10_000);
}

/** Resta acotada a 0 (ej. saldo pendiente). */
export function subtractFloor(a: number, b: number): number {
  assertCents(a);
  assertCents(b);
  return Math.max(0, a - b);
}

/** Formatea centavos para mostrar en la UI. */
export function formatMoney(
  cents: number,
  options: Partial<MoneyFormatOptions> = {},
): string {
  assertCents(cents);
  const { currency, locale } = { ...DEFAULT_FORMAT, ...options };
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    cents / 100,
  );
}
