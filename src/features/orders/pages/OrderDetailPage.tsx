import { ArrowLeft, MessageCircle } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { EmptyState } from "../../../components/ui/EmptyState";
import { IconButton } from "../../../components/ui/IconButton";
import { Money } from "../../../components/ui/Money";
import { Skeleton } from "../../../components/ui/Skeleton";
import {
  ORDER_CHANNEL_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from "../../../domain/labels";
import type { Order, Payment } from "../../../domain/schemas";
import { formatDate, formatDateTime } from "../../../lib/format";
import { buildOrderMessage, buildWhatsAppUrl } from "../../../lib/whatsapp";
import { useCustomer } from "../../customers/hooks";
import { useSettings } from "../../settings/hooks";
import { StatusActions } from "../components/StatusActions";
import { useOrder, useOrderPayments } from "../hooks";
import {
  isOverdue,
  itemsSubtotal,
  ORDER_STATUS_TONE,
  orderBalance,
  statusHistory,
  toOrderMessageInput,
} from "../logic";

type MoneyOpts = { currency?: string; locale?: string };

export function OrderDetailPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const order = useOrder(orderId);
  const payments = useOrderPayments(orderId);
  const customer = useCustomer(order.data?.customerId);
  const settings = useSettings();
  const money: MoneyOpts = {
    currency: settings.data?.currency,
    locale: settings.data?.locale,
  };

  if (order.isLoading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (order.isError || !order.data) {
    return (
      <EmptyState
        title="No encontramos este pedido"
        action={
          <Link to="/pedidos">
            <Button>Ir a pedidos</Button>
          </Link>
        }
      />
    );
  }

  const o = order.data;
  const customerLoading = Boolean(o.customerId) && customer.isLoading;
  const waHref =
    settings.data && !customerLoading
      ? buildWhatsAppUrl(
          buildOrderMessage(
            toOrderMessageInput(o, customer.data, settings.data),
          ),
          customer.data?.phone,
        )
      : undefined;

  return (
    <article className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <IconButton label="Volver" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} aria-hidden />
        </IconButton>
        <h1 className="flex-1 text-xl font-bold">Pedido {o.number}</h1>
        <Badge tone={ORDER_STATUS_TONE[o.status]}>
          {ORDER_STATUS_LABELS[o.status]}
        </Badge>
      </div>

      <p className="text-sm text-neutral-700">
        {o.customerId ? (
          <Link
            to={`/clientes/${o.customerId}`}
            className="font-semibold text-pink-700 underline"
          >
            {customer.data?.name ?? "…"}
          </Link>
        ) : (
          <span className="font-semibold">Sin cliente</span>
        )}{" "}
        · {ORDER_CHANNEL_LABELS[o.channel]}
      </p>

      <Items order={o} {...money} />
      <Totals order={o} {...money} />
      <PaymentsList
        payments={payments.data}
        loading={payments.isLoading}
        {...money}
      />
      <History order={o} />

      {o.status !== "cancelled" && (
        <a
          href={waHref}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!waHref}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-green-600 px-5 text-base font-semibold text-white active:bg-green-800 aria-disabled:opacity-50"
        >
          <MessageCircle size={20} aria-hidden />
          {customer.data
            ? `Enviar resumen a ${customer.data.name.split(/\s+/)[0]}`
            : "Enviar resumen por WhatsApp"}
        </a>
      )}

      <StatusActions
        order={o}
        hasCustomer={Boolean(o.customerId)}
        reservationDays={settings.data?.reservationDays ?? 7}
      />
    </article>
  );
}

function Items({ order, currency, locale }: { order: Order } & MoneyOpts) {
  return (
    <section aria-labelledby="items-title" className="flex flex-col gap-2">
      <h2 id="items-title" className="text-base font-semibold">
        Prendas ({order.items.reduce((n, i) => n + i.qty, 0)})
      </h2>
      <ul className="flex flex-col gap-2">
        {order.items.map((i) => (
          <li
            key={`${i.variantId}`}
            className="flex items-start justify-between gap-3 rounded-xl border border-neutral-200 p-3 text-sm"
          >
            <div className="min-w-0">
              <p className="font-semibold">
                {i.qty} × {i.snapshot.productName}
              </p>
              <p className="text-xs text-neutral-600">
                Talla {i.snapshot.size} · {i.snapshot.color} ·{" "}
                <Money
                  cents={i.snapshot.unitPrice}
                  currency={currency}
                  locale={locale}
                />{" "}
                c/u
              </p>
            </div>
            <Money
              cents={i.snapshot.unitPrice * i.qty}
              currency={currency}
              locale={locale}
              className="font-bold"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Totals({ order, currency, locale }: { order: Order } & MoneyOpts) {
  const balance = orderBalance(order);
  const showPayment = order.status !== "cancelled";
  const row = (label: string, cents: number, bold = false) => (
    <div className={`flex justify-between ${bold ? "text-lg font-bold" : ""}`}>
      <dt className={bold ? "" : "text-neutral-600"}>{label}</dt>
      <dd>
        <Money cents={cents} currency={currency} locale={locale} />
      </dd>
    </div>
  );
  return (
    <dl className="flex flex-col gap-1 rounded-xl bg-neutral-50 p-3 text-sm">
      {row("Subtotal", itemsSubtotal(order.items))}
      {order.discount > 0 && row("Descuento", -order.discount)}
      {order.deliveryFee > 0 && row("Delivery", order.deliveryFee)}
      {row("Total", order.total, true)}
      {showPayment && row("Pagado", order.paidAmount)}
      {showPayment && row("Saldo", balance)}
      {order.status === "reserved" && order.dueDate && (
        <div className="flex justify-between">
          <dt className="text-neutral-600">Fecha límite</dt>
          <dd
            className={
              isOverdue(order.dueDate) ? "font-semibold text-red-700" : ""
            }
          >
            {formatDate(order.dueDate)}
            {isOverdue(order.dueDate) && " · vencido"}
          </dd>
        </div>
      )}
    </dl>
  );
}

function PaymentsList({
  payments,
  loading,
  currency,
  locale,
}: {
  payments: Payment[] | undefined;
  loading: boolean;
} & MoneyOpts) {
  return (
    <section aria-labelledby="payments-title" className="flex flex-col gap-2">
      <h2 id="payments-title" className="text-base font-semibold">
        Pagos
      </h2>
      {loading ? (
        <Skeleton className="h-12 w-full" />
      ) : !payments || payments.length === 0 ? (
        <p className="text-sm text-neutral-600">Sin pagos registrados.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {payments.map((p) => (
            <li
              key={p.id}
              className="flex items-center justify-between rounded-xl border border-neutral-200 p-3 text-sm"
            >
              <span>
                {PAYMENT_METHOD_LABELS[p.method]}
                <span className="block text-xs text-neutral-600">
                  {formatDateTime(p.createdAt)}
                </span>
              </span>
              <Money
                cents={p.amount}
                currency={currency}
                locale={locale}
                className="font-semibold"
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function History({ order }: { order: Order }) {
  return (
    <section aria-labelledby="history-title" className="flex flex-col gap-2">
      <h2 id="history-title" className="text-base font-semibold">
        Historial
      </h2>
      <ol className="flex flex-col gap-1 border-l-2 border-neutral-200 pl-3 text-sm">
        {statusHistory(order).map((h) => (
          <li key={h.label}>
            {h.label}
            <span className="block text-xs text-neutral-600">
              {formatDateTime(h.at)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
