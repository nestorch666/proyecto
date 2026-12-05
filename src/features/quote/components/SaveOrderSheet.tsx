import { ArrowLeft, BadgeCheck, Bookmark, FileText } from "lucide-react";
import { useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { IconButton } from "../../../components/ui/IconButton";
import { Input } from "../../../components/ui/Input";
import { Money } from "../../../components/ui/Money";
import type { PaymentInput } from "../../../data";
import { PAYMENT_METHOD_LABELS } from "../../../domain/labels";
import { PAYMENT_METHODS, type PaymentMethod } from "../../../domain/schemas";
import {
  defaultDueDate,
  dueDateToISO,
  type ReservationCheck,
  type SaveMode,
  toDateInput,
  validateReservation,
} from "../logic";

export type SaveExtra = {
  dueDate?: string;
  initialPayment?: PaymentInput;
};

type Props = {
  open: boolean;
  onClose: () => void;
  /** Total del borrador en centavos. */
  total: number;
  hasCustomer: boolean;
  reservationDays: number;
  currency?: string;
  locale?: string;
  pending: boolean;
  /** Error del último intento (ej. stock insuficiente). */
  error?: string;
  onSave: (mode: SaveMode, extra?: SaveExtra) => void;
};

export function SaveOrderSheet({ open, onClose, ...rest }: Props) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Guardar pedido">
      <SaveFlow {...rest} />
    </BottomSheet>
  );
}

type Step = "menu" | "reserved" | "delivered";

/** Se monta al abrir el sheet, así cada apertura parte de cero. */
function SaveFlow({
  total,
  hasCustomer,
  reservationDays,
  currency,
  locale,
  pending,
  error,
  onSave,
}: Omit<Props, "open" | "onClose">) {
  const [step, setStep] = useState<Step>("menu");
  const [depositText, setDepositText] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("efectivo");
  const [dueDate, setDueDate] = useState(() =>
    defaultDueDate(new Date(), reservationDays),
  );
  const [check, setCheck] = useState<ReservationCheck>();

  const errorBox = error && (
    <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
      {error}
    </p>
  );

  const confirmReservation = () => {
    const result = validateReservation({
      total,
      depositText,
      dueDate,
      now: new Date(),
    });
    setCheck(result);
    if (result.depositError || result.dueDateError) return;
    onSave("reserved", {
      dueDate: dueDateToISO(dueDate),
      initialPayment:
        result.deposit > 0 ? { amount: result.deposit, method } : undefined,
    });
  };

  const methodChips = (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-1 text-sm font-medium text-neutral-700">
        Método de pago
      </legend>
      <div className="flex flex-wrap gap-2">
        {PAYMENT_METHODS.map((m) => (
          <Chip key={m} selected={method === m} onClick={() => setMethod(m)}>
            {PAYMENT_METHOD_LABELS[m]}
          </Chip>
        ))}
      </div>
    </fieldset>
  );

  if (step === "menu") {
    return (
      <div className="flex flex-col gap-3 pb-2">
        {errorBox}
        <Button
          fullWidth
          disabled={pending || !hasCustomer}
          onClick={() => setStep("reserved")}
        >
          <Bookmark size={20} aria-hidden /> Apartar
        </Button>
        {!hasCustomer && (
          <p className="-mt-1 text-sm text-neutral-600">
            Para apartar elige primero un cliente.
          </p>
        )}
        <Button
          variant="secondary"
          fullWidth
          disabled={pending}
          onClick={() => onSave("quoted")}
        >
          <FileText size={20} aria-hidden />
          {pending ? "Guardando…" : "Guardar como cotizado"}
        </Button>
        <Button
          variant="secondary"
          fullWidth
          disabled={pending}
          onClick={() => setStep("delivered")}
        >
          <BadgeCheck size={20} aria-hidden /> Vendido / Entregado
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 pb-2">
      <div className="flex items-center gap-1">
        <IconButton label="Volver" onClick={() => setStep("menu")}>
          <ArrowLeft size={22} aria-hidden />
        </IconButton>
        <p className="text-sm text-neutral-700">
          {step === "reserved" ? "Apartar" : "Vendido / Entregado"} · Total{" "}
          <Money
            cents={total}
            currency={currency}
            locale={locale}
            className="font-bold"
          />
        </p>
      </div>
      {errorBox}

      {step === "reserved" ? (
        <>
          <p className="text-sm text-neutral-600">
            Se descuenta el stock de las prendas hasta que se pague o se
            cancele.
          </p>
          <Input
            label="Abono inicial (opcional)"
            inputMode="decimal"
            placeholder="0"
            value={depositText}
            onChange={(e) => {
              setDepositText(e.target.value);
              setCheck((c) => c && { ...c, depositError: undefined });
            }}
            error={check?.depositError}
          />
          {depositText.trim() !== "" && methodChips}
          <Input
            label="Fecha límite"
            type="date"
            min={toDateInput(new Date())}
            value={dueDate}
            onChange={(e) => {
              setDueDate(e.target.value);
              setCheck((c) => c && { ...c, dueDateError: undefined });
            }}
            error={check?.dueDateError}
          />
          <Button fullWidth disabled={pending} onClick={confirmReservation}>
            {pending ? "Guardando…" : "Confirmar apartado"}
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-neutral-600">
            Descuenta el stock y registra el pago completo del pedido.
          </p>
          {methodChips}
          <Button
            fullWidth
            disabled={pending}
            onClick={() =>
              onSave("delivered", {
                initialPayment:
                  total > 0 ? { amount: total, method } : undefined,
              })
            }
          >
            {pending ? "Guardando…" : "Confirmar venta"}
          </Button>
        </>
      )}
    </div>
  );
}
