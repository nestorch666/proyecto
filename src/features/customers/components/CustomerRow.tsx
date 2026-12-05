import { MessageCircle } from "lucide-react";
import { Link } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { customerTagLabel } from "../../../domain/labels";
import { formatMoney } from "../../../domain/money";
import type { Customer } from "../../../domain/schemas";
import { initials, timeAgo } from "../../../lib/format";
import { phoneDigits } from "../../../lib/phone";
import type { CustomerSummary } from "../logic";

type Props = {
  customer: Customer;
  summary?: CustomerSummary;
  currency: string;
  locale: string;
};

export function CustomerRow({ customer, summary, currency, locale }: Props) {
  const balance = summary?.pendingBalance ?? 0;
  const waHref = `https://wa.me/${phoneDigits(customer.phone)}`;

  return (
    <li className="flex items-stretch rounded-xl border border-neutral-200 bg-white">
      <Link
        to={`/clientes/${customer.id}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-l-xl p-3 active:bg-neutral-50"
      >
        <div
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-pink-100 text-sm font-bold text-pink-800"
        >
          {initials(customer.name)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{customer.name}</p>
          <p className="truncate text-sm text-neutral-600">
            {customer.usualSize ? `Talla ${customer.usualSize} · ` : ""}
            {summary?.lastPurchaseAt
              ? `Compró ${timeAgo(summary.lastPurchaseAt)}`
              : "Sin compras"}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {customer.tags.map((t) => (
              <Badge key={t}>{customerTagLabel(t)}</Badge>
            ))}
            {balance > 0 && (
              <Badge tone="warning">
                Debe {formatMoney(balance, { currency, locale })}
              </Badge>
            )}
          </div>
        </div>
      </Link>
      {/* Zona propia, separada por divisor y con margen, para no activarla al tocar la fila. */}
      <div className="flex items-center border-l border-neutral-200 px-3">
        <a
          href={waHref}
          target="_blank"
          rel="noreferrer"
          aria-label={`WhatsApp a ${customer.name}`}
          className="flex size-12 items-center justify-center rounded-full bg-green-100 text-green-800 active:bg-green-200"
        >
          <MessageCircle size={22} aria-hidden />
        </a>
      </div>
    </li>
  );
}
