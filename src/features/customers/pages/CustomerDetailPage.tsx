import { ChevronLeft, MessageCircle, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { EmptyState } from "../../../components/ui/EmptyState";
import { IconButton } from "../../../components/ui/IconButton";
import { Money } from "../../../components/ui/Money";
import { Skeleton } from "../../../components/ui/Skeleton";
import { customerTagLabel, ORDER_STATUS_LABELS } from "../../../domain/labels";
import type { Order } from "../../../domain/schemas";
import { formatDate, initials } from "../../../lib/format";
import { phoneDigits } from "../../../lib/phone";
import { useOrders } from "../../orders/hooks";
import { orderPath } from "../../orders/paths";
import { useSettings } from "../../settings/hooks";
import { CustomerSheet } from "../components/CustomerSheet";
import { useCustomer } from "../hooks";
import { customerStats, ordersOfCustomer } from "../logic";

const STATUS_TONE = {
  inquiry: "neutral",
  quoted: "info",
  reserved: "warning",
  delivered: "success",
  cancelled: "danger",
} as const;

export function CustomerDetailPage() {
  const { customerId } = useParams();
  const customer = useCustomer(customerId);
  const orders = useOrders();
  const settings = useSettings();
  const [editing, setEditing] = useState(false);

  const history = useMemo(
    () => ordersOfCustomer(orders.data ?? [], customerId ?? ""),
    [orders.data, customerId],
  );
  const stats = useMemo(() => customerStats(history), [history]);
  const money = {
    currency: settings.data?.currency ?? "USD",
    locale: settings.data?.locale ?? "es",
  };

  const back = (
    <Link
      to="/clientes"
      aria-label="Volver a clientes"
      className="flex size-11 items-center justify-center rounded-full active:bg-neutral-100"
    >
      <ChevronLeft size={24} aria-hidden />
    </Link>
  );

  if (customer.isPending) {
    return (
      <section className="space-y-3">
        {back}
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-32 w-full" />
      </section>
    );
  }

  if (customer.isError || !customer.data) {
    return (
      <section className="space-y-3">
        {back}
        <EmptyState
          title="Cliente no encontrado"
          description="Puede que haya sido eliminado."
          action={
            <Link
              to="/clientes"
              className="inline-flex min-h-11 items-center rounded-xl border border-neutral-300 bg-white px-4 font-medium"
            >
              Ver clientes
            </Link>
          }
        />
      </section>
    );
  }

  const c = customer.data;

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-1">
        {back}
        <h1 className="flex-1 truncate text-xl font-bold">{c.name}</h1>
        <IconButton label="Editar cliente" onClick={() => setEditing(true)}>
          <Pencil size={20} aria-hidden />
        </IconButton>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-neutral-200 bg-white p-3">
        <div
          aria-hidden
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-pink-100 font-bold text-pink-800"
        >
          {initials(c.name)}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm text-neutral-700">{c.phone}</p>
          {c.usualSize && (
            <p className="text-sm text-neutral-700">
              Talla habitual: <strong>{c.usualSize}</strong>
            </p>
          )}
          {c.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {c.tags.map((t) => (
                <Badge key={t}>{customerTagLabel(t)}</Badge>
              ))}
            </div>
          )}
          {c.notes && (
            <p className="whitespace-pre-wrap text-sm text-neutral-600">
              {c.notes}
            </p>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Total comprado">
          <Money cents={stats.totalPurchased} {...money} />
        </Stat>
        <Stat label="Pedidos">{stats.orderCount}</Stat>
        <Stat label="Saldo pendiente" warn={stats.pendingBalance > 0}>
          <Money cents={stats.pendingBalance} {...money} />
        </Stat>
      </dl>

      <div className="grid grid-cols-2 gap-2">
        <a
          href={`https://wa.me/${phoneDigits(c.phone)}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-green-600 px-4 font-semibold text-white active:bg-green-800"
        >
          <MessageCircle size={20} aria-hidden /> WhatsApp
        </a>
        <Link
          to={`/cotizar?cliente=${c.id}`}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-pink-600 px-4 font-semibold text-white active:bg-pink-800"
        >
          <Plus size={20} aria-hidden /> Nueva cotización
        </Link>
      </div>

      <div className="space-y-2">
        <h2 className="font-bold">Historial de pedidos</h2>
        {orders.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : history.length === 0 ? (
          <EmptyState
            title="Sin pedidos"
            description="Crea una cotización para empezar su historial."
            action={
              <Link
                to={`/cotizar?cliente=${c.id}`}
                className="inline-flex min-h-11 items-center rounded-xl border border-neutral-300 bg-white px-4 font-medium"
              >
                Nueva cotización
              </Link>
            }
          />
        ) : (
          <ul className="space-y-2">
            {history.map((o) => (
              <OrderHistoryCard key={o.id} order={o} {...money} />
            ))}
          </ul>
        )}
      </div>

      <CustomerSheet
        open={editing}
        onClose={() => setEditing(false)}
        customer={c}
      />
    </section>
  );
}

function Stat({
  label,
  warn,
  children,
}: {
  label: string;
  warn?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-xl border p-2 ${warn ? "border-amber-300 bg-amber-50" : "border-neutral-200 bg-white"}`}
    >
      <dd className="text-base font-bold">{children}</dd>
      <dt className="text-xs text-neutral-600">{label}</dt>
    </div>
  );
}

function OrderHistoryCard({
  order,
  currency,
  locale,
}: {
  order: Order;
  currency: string;
  locale: string;
}) {
  const summary = order.items
    .map((i) => `${i.qty}× ${i.snapshot.productName} ${i.snapshot.size}`)
    .join(", ");
  return (
    <li>
      <Link
        to={orderPath(order.id)}
        className="block min-h-11 rounded-xl border border-neutral-200 bg-white p-3 active:bg-neutral-50"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold">{order.number}</span>
          <Badge tone={STATUS_TONE[order.status]}>
            {ORDER_STATUS_LABELS[order.status]}
          </Badge>
        </div>
        {summary && (
          <p className="mt-1 truncate text-sm text-neutral-600">{summary}</p>
        )}
        <div className="mt-1 flex items-center justify-between text-sm">
          <span className="text-neutral-600">
            {formatDate(order.createdAt)}
          </span>
          <Money
            cents={order.total}
            currency={currency}
            locale={locale}
            className="font-semibold"
          />
        </div>
      </Link>
    </li>
  );
}
