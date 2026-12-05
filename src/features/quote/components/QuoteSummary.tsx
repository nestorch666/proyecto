import { Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Badge } from "../../../components/ui/Badge";
import { Chip } from "../../../components/ui/Chip";
import { IconButton } from "../../../components/ui/IconButton";
import { Input } from "../../../components/ui/Input";
import { Money } from "../../../components/ui/Money";
import { Stepper } from "../../../components/ui/Stepper";
import type { DiscountInput } from "../../../domain/pricing";
import {
  buildDiscount,
  type QuoteSummary as DraftSummary,
  parseMoneyInput,
} from "../logic";

type Props = {
  summary: DraftSummary;
  deliveryFee: number;
  discount?: DiscountInput;
  currency?: string;
  locale?: string;
  onQty: (variantId: string, qty: number) => void;
  onRemove: (variantId: string) => void;
  onDeliveryFee: (cents: number) => void;
  onDiscount: (discount: DiscountInput | undefined) => void;
  /** Acción principal junto al total sticky (ej. "Enviar"). */
  action?: ReactNode;
};

/**
 * Los campos de delivery y descuento guardan su propio texto mientras se escribe.
 * Si el borrador cambia desde fuera (limpiar, preselección), la página remonta
 * este componente con otra `key`.
 */

/** Centavos a texto de campo (vacío si es 0). */
const centsText = (cents: number) => (cents > 0 ? String(cents / 100) : "");

function discountText(discount?: DiscountInput): string {
  if (!discount) return "";
  return discount.type === "percent"
    ? String(discount.value)
    : centsText(discount.value);
}

export function QuoteSummary({
  summary,
  deliveryFee,
  discount,
  currency,
  locale,
  onQty,
  onRemove,
  onDeliveryFee,
  onDiscount,
  action,
}: Props) {
  const { pricing } = summary;
  const [deliveryText, setDeliveryText] = useState(centsText(deliveryFee));
  const [discountType, setDiscountType] =
    useState<DiscountInput["type"]>("amount");
  const [discountValue, setDiscountValue] = useState(discountText(discount));

  const money = { currency, locale };

  return (
    <section
      aria-labelledby="quote-lines-title"
      className="flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="quote-lines-title" className="text-base font-semibold">
          Prendas ({summary.qty})
        </h2>
        {summary.wholesale && summary.qty > 0 && (
          <Badge tone="info">Precio mayorista</Badge>
        )}
      </div>

      {summary.lines.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 p-4 text-center text-sm text-neutral-600">
          Aún no hay prendas. Busca una abajo y toca para agregarla.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {summary.lines.map((l) => (
            <li
              key={l.variant.id}
              className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {l.product.name}
                  </p>
                  <p className="text-xs text-neutral-600">
                    Talla {l.variant.size} · {l.variant.color} ·{" "}
                    <Money cents={l.unitPrice} {...money} /> c/u
                  </p>
                </div>
                <Money
                  cents={l.lineTotal}
                  {...money}
                  className="text-sm font-bold"
                />
              </div>
              <div className="flex items-center justify-between">
                <Stepper
                  label={`Cantidad de ${l.product.name}`}
                  value={l.qty}
                  min={1}
                  max={l.variant.stock}
                  onChange={(n) => onQty(l.variant.id, n)}
                />
                <div className="flex items-center gap-1">
                  {l.qty >= l.variant.stock && (
                    <span className="text-xs text-amber-800">Máx. stock</span>
                  )}
                  <IconButton
                    label={`Quitar ${l.product.name}`}
                    onClick={() => onRemove(l.variant.id)}
                  >
                    <Trash2 size={20} aria-hidden />
                  </IconButton>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Delivery"
          inputMode="decimal"
          placeholder="0"
          value={deliveryText}
          onChange={(e) => {
            setDeliveryText(e.target.value);
            onDeliveryFee(parseMoneyInput(e.target.value));
          }}
        />
        <div className="flex flex-col gap-1">
          <Input
            label="Descuento"
            inputMode="decimal"
            placeholder="0"
            value={discountValue}
            onChange={(e) => {
              setDiscountValue(e.target.value);
              onDiscount(buildDiscount(discountType, e.target.value));
            }}
          />
        </div>
      </div>
      <fieldset className="m-0 flex items-center gap-2 border-0 p-0">
        <legend className="sr-only">Tipo de descuento</legend>
        <span aria-hidden className="text-sm text-neutral-700">
          Descuento en:
        </span>
        <Chip
          selected={discountType === "amount"}
          onClick={() => {
            setDiscountType("amount");
            onDiscount(buildDiscount("amount", discountValue));
          }}
        >
          Monto
        </Chip>
        <Chip
          selected={discountType === "percent"}
          onClick={() => {
            setDiscountType("percent");
            onDiscount(buildDiscount("percent", discountValue));
          }}
        >
          %
        </Chip>
      </fieldset>

      <dl className="flex flex-col gap-1 text-sm">
        <Row label="Subtotal" cents={pricing.subtotal} {...money} />
        {pricing.discount > 0 && (
          <Row label="Descuento" cents={-pricing.discount} {...money} />
        )}
        {pricing.deliveryFee > 0 && (
          <Row label="Delivery" cents={pricing.deliveryFee} {...money} />
        )}
      </dl>

      {/* Sticky sobre la barra inferior de navegación (≈57 px + safe area). */}
      <div
        aria-live="polite"
        className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex items-center justify-between border-t border-neutral-200 bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]"
      >
        <div>
          <p className="text-xs text-neutral-600">
            Total · {summary.qty} {summary.qty === 1 ? "prenda" : "prendas"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Money
            cents={pricing.total}
            {...money}
            className="text-2xl font-extrabold text-pink-700"
          />
          {action}
        </div>
      </div>
    </section>
  );
}

function Row({
  label,
  cents,
  currency,
  locale,
}: {
  label: string;
  cents: number;
  currency?: string;
  locale?: string;
}) {
  return (
    <div className="flex justify-between">
      <dt className="text-neutral-600">{label}</dt>
      <dd>
        <Money cents={cents} currency={currency} locale={locale} />
      </dd>
    </div>
  );
}
