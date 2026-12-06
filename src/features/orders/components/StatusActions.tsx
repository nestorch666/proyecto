import { MoreVertical } from "lucide-react";
import { useEffect, useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { IconButton } from "../../../components/ui/IconButton";
import { useToast } from "../../../components/ui/toastContext";
import { OrderTransitionError } from "../../../data";
import { ORDER_STATUS_LABELS } from "../../../domain/labels";
import type { Order, OrderStatus } from "../../../domain/schemas";
import { useTransitionOrder } from "../hooks";
import {
  describeOrderShortage,
  describeTransition,
  nextStatus,
  otherTransitions,
} from "../logic";

type Props = {
  order: Order;
  /** Movimiento pendiente de confirmar; lo controla la página para abrirlo desde otros botones. */
  target: OrderStatus | null;
  onTargetChange: (target: OrderStatus | null) => void;
  hasCustomer: boolean;
  reservationDays: number;
};

function errorMessage(err: unknown, order: Order): string {
  if (err instanceof OrderTransitionError) {
    if (err.detail.code === "insufficient_stock") {
      return describeOrderShortage(err.detail.shortages, order.items);
    }
    return "Ese cambio de estado ya no está permitido. Vuelve a abrir el pedido.";
  }
  return "No se pudo cambiar el estado. Intenta de nuevo.";
}

/**
 * Botón principal "Mover a <siguiente>" + menú "Más acciones" (saltos y cancelar).
 * Todo cambio pasa por una confirmación que explica qué pasa con el stock.
 */
export function StatusActions({
  order,
  target,
  onTargetChange,
  hasCustomer,
  reservationDays,
}: Props) {
  const toast = useToast();
  const transition = useTransitionOrder();
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState<string>();

  // Un error de un intento anterior no debe verse al abrir otra confirmación.
  useEffect(() => {
    void target;
    setError(undefined);
  }, [target]);

  const next = nextStatus(order.status);
  const others = otherTransitions(order.status);
  if (!next && others.length === 0) return null; // entregado / cancelado

  const ask = (to: OrderStatus) => {
    setMenuOpen(false);
    onTargetChange(to);
  };

  const confirm = () => {
    if (!target) return;
    transition.mutate(
      { orderId: order.id, to: target },
      {
        onSuccess: () => {
          toast.show(
            target === "cancelled"
              ? `Pedido ${order.number} cancelado`
              : `Pedido ${order.number}: ${ORDER_STATUS_LABELS[target]}`,
          );
          onTargetChange(null);
        },
        onError: (err) => setError(errorMessage(err, order)),
      },
    );
  };

  const copy = target
    ? describeTransition(order.status, target, {
        reservationDays,
        now: new Date(),
        hasCustomer,
      })
    : null;

  return (
    <>
      {/* Sticky sobre la barra de navegación (≈57 px + safe area). */}
      <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex items-center gap-2 border-t border-neutral-200 bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        {next && (
          <Button fullWidth onClick={() => ask(next)}>
            Mover a {ORDER_STATUS_LABELS[next]}
          </Button>
        )}
        {others.length > 0 && (
          <IconButton
            label="Más acciones"
            className="size-12 shrink-0 border border-neutral-300"
            onClick={() => setMenuOpen(true)}
          >
            <MoreVertical size={22} aria-hidden />
          </IconButton>
        )}
      </div>

      <BottomSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Más acciones"
      >
        <div className="flex flex-col gap-2 pb-2">
          {others.map((to) => (
            <Button
              key={to}
              variant={to === "cancelled" ? "danger" : "secondary"}
              fullWidth
              onClick={() => ask(to)}
            >
              {to === "cancelled"
                ? "Cancelar pedido"
                : `Mover a ${ORDER_STATUS_LABELS[to]}`}
            </Button>
          ))}
        </div>
      </BottomSheet>

      <BottomSheet
        open={target !== null}
        onClose={() => onTargetChange(null)}
        title={copy?.title ?? "Confirmar"}
      >
        {copy && (
          <div className="flex flex-col gap-3 pb-2">
            <p className="text-sm text-neutral-700">
              Pedido {order.number}: {ORDER_STATUS_LABELS[order.status]} →{" "}
              <strong>{target ? ORDER_STATUS_LABELS[target] : ""}</strong>
            </p>
            <p className="text-base">{copy.description}</p>
            {copy.warning && (
              <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                {copy.warning}
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-xl bg-red-50 p-3 text-sm text-red-900"
              >
                {error}
              </p>
            )}
            <Button
              fullWidth
              variant={copy.danger ? "danger" : "primary"}
              disabled={transition.isPending}
              onClick={confirm}
            >
              {transition.isPending ? "Guardando…" : copy.confirmLabel}
            </Button>
            <Button
              fullWidth
              variant="ghost"
              disabled={transition.isPending}
              onClick={() => onTargetChange(null)}
            >
              {copy.danger ? "No, volver" : "Ahora no"}
            </Button>
          </div>
        )}
      </BottomSheet>
    </>
  );
}
