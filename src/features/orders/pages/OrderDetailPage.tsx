import { ArrowLeft } from "lucide-react";
import { Link, useParams } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { EmptyState } from "../../../components/ui/EmptyState";
import { Money } from "../../../components/ui/Money";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ORDER_STATUS_LABELS } from "../../../domain/labels";
import { formatDate } from "../../../lib/format";
import { useCustomer } from "../../customers/hooks";
import { useSettings } from "../../settings/hooks";
import { useOrder } from "../hooks";

/**
 * Detalle PROVISIONAL (solo lectura) para que guardar una cotización tenga a dónde
 * navegar. La tarea 5.2 lo reemplaza con totales, pagos, historial y transiciones.
 */
export function OrderDetailPage() {
  const { orderId } = useParams();
  const order = useOrder(orderId);
  const customer = useCustomer(order.data?.customerId);
  const settings = useSettings();
  const money = {
    currency: settings.data?.currency,
    locale: settings.data?.locale,
  };

  if (order.isLoading) return <Skeleton className="h-40 w-full" />;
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

  return (
    <article className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Link
          to="/pedidos"
          aria-label="Volver a pedidos"
          className="flex size-11 items-center justify-center rounded-full active:bg-neutral-200"
        >
          <ArrowLeft size={22} aria-hidden />
        </Link>
        <h1 className="flex-1 text-xl font-bold">Pedido {o.number}</h1>
        <Badge tone={o.status === "reserved" ? "warning" : "info"}>
          {ORDER_STATUS_LABELS[o.status]}
        </Badge>
      </div>
      <p className="text-sm text-neutral-700">
        {o.customerId ? (customer.data?.name ?? "…") : "Sin cliente"}
        {o.dueDate && ` · Vence ${formatDate(o.dueDate)}`}
      </p>
      <ul className="flex flex-col gap-2">
        {o.items.map((i) => (
          <li
            key={i.variantId}
            className="flex justify-between gap-2 rounded-xl border border-neutral-200 p-3 text-sm"
          >
            <span>
              {i.qty} × {i.snapshot.productName} · {i.snapshot.size} ·{" "}
              {i.snapshot.color}
            </span>
            <Money cents={i.snapshot.unitPrice * i.qty} {...money} />
          </li>
        ))}
      </ul>
      <p className="flex justify-between text-lg font-bold">
        <span>Total</span>
        <Money cents={o.total} {...money} />
      </p>
      {o.paidAmount > 0 && (
        <p className="flex justify-between text-sm text-neutral-700">
          <span>Pagado</span>
          <Money cents={o.paidAmount} {...money} />
        </p>
      )}
    </article>
  );
}
