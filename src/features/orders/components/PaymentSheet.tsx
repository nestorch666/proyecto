import { type FormEvent, useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { Input } from "../../../components/ui/Input";
import { Money } from "../../../components/ui/Money";
import { useToast } from "../../../components/ui/toastContext";
import { InvalidPaymentError } from "../../../data";
import { PAYMENT_METHOD_LABELS } from "../../../domain/labels";
import {
  type Order,
  PAYMENT_METHODS,
  type PaymentMethod,
} from "../../../domain/schemas";
import { useAddPayment } from "../hooks";
import { centsToInput, orderBalance, validatePayment } from "../logic";

type Props = {
  open: boolean;
  onClose: () => void;
  order: Order;
  currency?: string;
  locale?: string;
};

export function PaymentSheet({ open, onClose, ...rest }: Props) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Registrar abono">
      <PaymentForm onClose={onClose} {...rest} />
    </BottomSheet>
  );
}

/** Se monta al abrir el sheet, así cada apertura parte de cero. */
function PaymentForm({
  order,
  currency,
  locale,
  onClose,
}: Omit<Props, "open">) {
  const toast = useToast();
  const addPayment = useAddPayment();
  const balance = orderBalance(order);
  const [text, setText] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("efectivo");
  const [error, setError] = useState<string>();
  const [serverError, setServerError] = useState<string>();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setServerError(undefined);
    const check = validatePayment(text, balance);
    setError(check.error);
    if (check.error) return;
    addPayment.mutate(
      { orderId: order.id, amount: check.amount, method },
      {
        onSuccess: (updated) => {
          toast.show(
            orderBalance(updated) === 0
              ? "Pago completo registrado"
              : "Abono registrado",
          );
          onClose();
        },
        onError: (err) =>
          setServerError(
            err instanceof InvalidPaymentError
              ? err.message
              : "No se pudo registrar el abono. Intenta de nuevo.",
          ),
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 pb-2" noValidate>
      <p className="text-sm text-neutral-700">
        Pedido {order.number} · Saldo pendiente{" "}
        <Money
          cents={balance}
          currency={currency}
          locale={locale}
          className="font-bold"
        />
      </p>
      {serverError && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-3 text-sm text-red-900"
        >
          {serverError}
        </p>
      )}
      <Input
        label="Monto del abono"
        inputMode="decimal"
        placeholder="0"
        autoFocus
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(undefined);
        }}
        error={error}
      />
      <Button
        variant="secondary"
        onClick={() => {
          setText(centsToInput(balance));
          setError(undefined);
        }}
      >
        Pagar todo el saldo
      </Button>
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
      <Button type="submit" fullWidth disabled={addPayment.isPending}>
        {addPayment.isPending ? "Guardando…" : "Registrar abono"}
      </Button>
    </form>
  );
}
