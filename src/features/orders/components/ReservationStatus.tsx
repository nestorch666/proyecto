import { CheckCircle2, MessageCircle, Wallet } from "lucide-react";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Money } from "../../../components/ui/Money";
import type { Order } from "../../../domain/schemas";
import { formatDate } from "../../../lib/format";
import {
  canReceivePayment,
  dueState,
  isFullyPaidReservation,
  orderBalance,
} from "../logic";

type Props = {
  order: Order;
  currency?: string;
  locale?: string;
  onRegisterPayment: () => void;
  onMarkDelivered: () => void;
  /** Enlace de WhatsApp del recordatorio; sin él (no hay cliente) no se ofrece. */
  reminderHref?: string;
};

/** Seguimiento de un apartado: vencimiento, saldo, abonar, recordar y entregar. */
export function ReservationStatus({
  order,
  currency,
  locale,
  onRegisterPayment,
  onMarkDelivered,
  reminderHref,
}: Props) {
  if (order.status !== "reserved") return null;
  const due = dueState(order.dueDate);
  const balance = orderBalance(order);

  return (
    <section
      aria-labelledby="reservation-title"
      className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="reservation-title" className="text-base font-semibold">
            Seguimiento del apartado
          </h2>
          {order.dueDate && (
            <p className="text-sm text-neutral-700">
              Fecha límite: {formatDate(order.dueDate)}
            </p>
          )}
        </div>
        {due && <Badge tone={due.tone}>{due.label}</Badge>}
      </div>

      <p className="flex items-baseline justify-between">
        <span className="text-sm text-neutral-700">Saldo pendiente</span>
        <Money
          cents={balance}
          currency={currency}
          locale={locale}
          className="text-2xl font-extrabold"
        />
      </p>

      {isFullyPaidReservation(order) ? (
        <div className="flex flex-col gap-2 rounded-xl bg-green-50 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-green-900">
            <CheckCircle2 size={20} aria-hidden /> Pago completo. ¿Lo
            entregamos?
          </p>
          <Button fullWidth onClick={onMarkDelivered}>
            Marcar como entregado
          </Button>
        </div>
      ) : (
        canReceivePayment(order) && (
          <div className="flex flex-col gap-2">
            <Button fullWidth onClick={onRegisterPayment}>
              <Wallet size={20} aria-hidden /> Registrar abono
            </Button>
            {reminderHref && (
              <a
                href={reminderHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-green-600 bg-white px-5 text-base font-semibold text-green-800 active:bg-green-50"
              >
                <MessageCircle size={20} aria-hidden /> Recordar pago
              </a>
            )}
          </div>
        )
      )}
    </section>
  );
}
