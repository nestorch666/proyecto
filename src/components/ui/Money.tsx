type Props = {
  /** Monto en centavos (entero). */
  cents: number;
  currency?: string;
  locale?: string;
  className?: string;
};

export function Money({
  cents,
  currency = "USD",
  locale = "es",
  className,
}: Props) {
  const text = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  }).format(cents / 100);
  return <span className={className}>{text}</span>;
}
