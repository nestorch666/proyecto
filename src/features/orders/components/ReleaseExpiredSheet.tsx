import { useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { Money } from "../../../components/ui/Money";
import { useToast } from "../../../components/ui/toastContext";
import type { Order } from "../../../domain/schemas";
import { useReleaseReservations } from "../hooks";
import { contactLabel, daysUntilDue, releasePlan } from "../logic";

type Props = {
  open: boolean;
  onClose: () => void;
  expired: readonly Order[];
  names: ReadonlyMap<string, string>;
  currency?: string | undefined;
  locale?: string | undefined;
};

/** Se monta al abrir, así cada vez parte con la selección por defecto. */
export function ReleaseExpiredSheet({ open, onClose, ...rest }: Props) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Liberar apartados vencidos"
    >
      <ReleaseFlow onClose={onClose} {...rest} />
    </BottomSheet>
  );
}

function ReleaseFlow({
  onClose,
  expired,
  names,
  currency,
  locale,
}: Omit<Props, "open">) {
  const toast = useToast();
  const release = useReleaseReservations();
  // Sin dinero cobrado: seleccionados. Con abono: hay que marcarlos a propósito.
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(expired.filter((o) => o.paidAmount <= 0).map((o) => o.id)),
  );
  const [confirmingPaid, setConfirmingPaid] = useState(false);

  const chosen = expired.filter((o) => selected.has(o.id));
  const plan = releasePlan(chosen);
  const money = { currency, locale };

  const toggle = (id: string) => {
    setConfirmingPaid(false);
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const run = () =>
    release.mutate(
      chosen.map((o) => o.id),
      {
        onSuccess: ({ released, failed }) => {
          toast.show(
            failed.length === 0
              ? `Liberados ${released.length}`
              : `Liberados ${released.length}, ${failed.length} falló`,
          );
          onClose();
        },
      },
    );

  const submit = () => {
    if (plan.withPayment.length > 0 && !confirmingPaid) {
      setConfirmingPaid(true);
      return;
    }
    run();
  };

  return (
    <div className="flex flex-col gap-3 pb-2">
      <ul className="flex flex-col gap-2">
        {expired.map((o) => {
          const late = Math.abs(daysUntilDue(o.dueDate ?? o.createdAt));
          return (
            <li key={o.id}>
              <label className="flex min-h-11 items-center gap-3 rounded-xl border border-neutral-200 p-3">
                <input
                  type="checkbox"
                  checked={selected.has(o.id)}
                  onChange={() => toggle(o.id)}
                  className="size-5 shrink-0 accent-pink-600"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {o.number}
                    <span className="font-normal text-neutral-700">
                      {" · "}
                      {contactLabel(
                        o,
                        o.customerId ? names.get(o.customerId) : undefined,
                      )}
                    </span>
                  </span>
                  <span className="block text-sm text-neutral-700">
                    Venció hace {late} {late === 1 ? "día" : "días"}
                  </span>
                  {o.paidAmount > 0 && (
                    <span className="block text-sm font-medium text-amber-800">
                      Abonó <Money cents={o.paidAmount} {...money} />
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <p className="text-sm text-neutral-700" aria-live="polite">
        {plan.units === 0
          ? "No hay apartados seleccionados."
          : `Vuelven ${plan.units} ${plan.units === 1 ? "prenda" : "prendas"} al stock: ${plan.stock
              .map((s) => `${s.qty} ${s.productName} ${s.size} ${s.color}`)
              .join(", ")}.`}
      </p>

      {confirmingPaid && (
        <p
          role="alert"
          className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900"
        >
          {plan.withPayment.length === 1
            ? "Uno de los apartados tiene dinero cobrado."
            : `${plan.withPayment.length} apartados tienen dinero cobrado.`}{" "}
          Al cancelarlos, tendrás que devolverlo o acordarlo con la clienta. La
          app no mueve ese dinero.
        </p>
      )}

      <Button
        fullWidth
        variant={confirmingPaid ? "danger" : "primary"}
        disabled={chosen.length === 0 || release.isPending}
        onClick={submit}
      >
        {confirmingPaid
          ? `Sí, liberar ${chosen.length} con dinero cobrado`
          : `Liberar ${chosen.length}`}
      </Button>
    </div>
  );
}
