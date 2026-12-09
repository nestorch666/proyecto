import { Link } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { Money } from "../../../components/ui/Money";
import { formatMoney } from "../../../domain/money";
import type { Order } from "../../../domain/schemas";
import { formatDate, timeAgo } from "../../../lib/format";
import {
  contactLabel,
  dueState,
  isNewCatalogRequest,
  orderBalance,
  summarizeItems,
} from "../logic";
import { orderPath } from "../paths";

type Props = {
  order: Order;
  /** Nombre del cliente; `undefined` si el pedido no tiene cliente. */
  customerName?: string;
  currency?: string;
  locale?: string;
};

export function OrderCard({ order, customerName, currency, locale }: Props) {
  const money = { currency, locale };
  // `formatMoney` no tolera `undefined` (los ajustes pueden no haber cargado aún).
  const formatOptions = {
    ...(currency && { currency }),
    ...(locale && { locale }),
  };
  const reserved = order.status === "reserved";
  const balance = orderBalance(order);
  const due = reserved ? dueState(order.dueDate) : undefined;
  const isNew = isNewCatalogRequest(order);

  return (
    <li>
      <Link
        to={orderPath(order.id)}
        className="flex min-h-11 flex-col gap-1 rounded-xl border border-neutral-200 bg-white p-3 active:bg-neutral-50"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-semibold">
            {order.number}
            {isNew && <Badge tone="info">Nuevo</Badge>}
          </span>
          <span className="text-xs text-neutral-600">
            {timeAgo(order.createdAt)}
          </span>
        </div>
        <p className="truncate text-sm font-medium">
          {contactLabel(order, customerName)}
          {order.channel === "catalogo" && (
            <span className="font-normal text-neutral-600"> · Catálogo</span>
          )}
        </p>
        <p className="truncate text-sm text-neutral-600">
          {summarizeItems(order.items)}
        </p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <Money
            cents={order.total}
            {...money}
            className="text-base font-bold"
          />
          {reserved && (
            <span className="flex flex-wrap items-center justify-end gap-1.5 text-xs">
              {balance > 0 ? (
                <Badge tone="warning">
                  Saldo {formatMoney(balance, formatOptions)}
                </Badge>
              ) : (
                <Badge tone="success">Pagado</Badge>
              )}
              {due && order.dueDate && (
                <>
                  <Badge tone={due.tone}>{due.label}</Badge>
                  <span className="text-neutral-600">
                    {formatDate(order.dueDate)}
                  </span>
                </>
              )}
            </span>
          )}
        </div>
      </Link>
    </li>
  );
}
