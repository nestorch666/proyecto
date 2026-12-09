import { CheckCircle2, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "../../../components/ui/Badge";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { IconButton } from "../../../components/ui/IconButton";
import { Input } from "../../../components/ui/Input";
import { Stepper } from "../../../components/ui/Stepper";
import {
  CATALOG_LIMITS,
  type CatalogRequest,
  type CatalogRequestItem,
} from "../../../domain/schemas";
import {
  type CatalogVariantInfo,
  describeQuantity,
  describeUnits,
  totalUnits,
  validateCatalogRequest,
} from "../logic";

export type SelectionRow = {
  /** Posición en la selección (para cambiar la cantidad). */
  index: number;
  item: CatalogRequestItem;
  info: CatalogVariantInfo;
};

export type Receipt = {
  /** Vacío si la solicitud fue descartada como bot (no se muestra número). */
  orderNumber: string;
  /** Aviso a la tienda; `null` si la tienda no tiene WhatsApp configurado. */
  whatsappUrl: string | null;
};

type Props = {
  open: boolean;
  onClose: () => void;
  storeName: string;
  rows: readonly SelectionRow[];
  receipt: Receipt | null;
  pending: boolean;
  error: string | null;
  onSetCount: (index: number, packCount: number) => void;
  onSubmit: (request: CatalogRequest) => void;
  /** El campo trampa venía lleno: se responde "enviado" sin guardar nada. */
  onBot: () => void;
  onKeepBrowsing: () => void;
};

export function SelectionSheet({
  open,
  onClose,
  storeName,
  rows,
  receipt,
  pending,
  error,
  onSetCount,
  onSubmit,
  onBot,
  onKeepBrowsing,
}: Props) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const items = rows.map((r) => r.item);

  const submit = () => {
    const result = validateCatalogRequest({ name, phone, items, website });
    if (result.ok) {
      setErrors({});
      onSubmit(result.data);
    } else if (result.bot) {
      onBot();
    } else {
      setErrors(result.errors);
    }
  };

  // Tras enviar se limpia el formulario para una próxima solicitud.
  const done = () => {
    setName("");
    setPhone("");
    setWebsite("");
    setErrors({});
    onKeepBrowsing();
  };

  return (
    <BottomSheet
      open={open}
      onClose={receipt ? done : onClose}
      title={receipt ? "Solicitud enviada" : "Mi selección"}
    >
      {receipt ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <CheckCircle2 size={48} className="text-green-600" aria-hidden />
          <h3 className="text-lg font-bold">¡Listo, recibimos tu solicitud!</h3>
          <p className="text-sm text-neutral-700">
            {receipt.orderNumber
              ? `Tu solicitud ${receipt.orderNumber} llegó a ${storeName}. `
              : `Tu solicitud llegó a ${storeName}. `}
            Te escribiremos para confirmar disponibilidad y precio.
          </p>
          {receipt.whatsappUrl && (
            <a
              href={receipt.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-green-700 px-5 text-base font-semibold text-white active:bg-green-900"
            >
              Avisar por WhatsApp
            </a>
          )}
          <Button variant="secondary" fullWidth onClick={done}>
            Seguir viendo
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="text-sm text-neutral-600">Tu selección está vacía.</p>
          <Button variant="secondary" onClick={onClose}>
            Ver prendas
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <ul className="m-0 flex list-none flex-col divide-y divide-neutral-200 p-0">
            {rows.map(({ index, item, info }) => (
              <li key={`${item.variantId}-${item.pack}`} className="py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{info.product.name}</p>
                    <p className="text-sm text-neutral-600">
                      Talla {info.variant.size} · {info.variant.color}
                    </p>
                  </div>
                  <IconButton
                    label={`Quitar ${info.product.name}`}
                    onClick={() => onSetCount(index, 0)}
                  >
                    <Trash2 size={20} aria-hidden />
                  </IconButton>
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col items-start gap-1">
                    <span className="text-sm font-medium">
                      {describeQuantity(item)}
                    </span>
                    {!info.variant.available && (
                      <Badge tone="warning">Agotada por ahora</Badge>
                    )}
                  </div>
                  <Stepper
                    value={item.packCount}
                    min={1}
                    max={CATALOG_LIMITS.maxPackCount}
                    label={`Cantidad de ${info.product.name}`}
                    onChange={(n) => onSetCount(index, n)}
                  />
                </div>
              </li>
            ))}
          </ul>
          <p className="text-sm font-semibold">
            Total: {describeUnits(totalUnits(items))}
          </p>

          <Input
            label="Tu nombre"
            name="name"
            autoComplete="name"
            enterKeyHint="next"
            value={name}
            error={errors.name}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            label="Tu teléfono (WhatsApp)"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            enterKeyHint="send"
            value={phone}
            error={errors.phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          {/* Campo trampa: las personas no lo ven ni lo llenan. */}
          <div
            aria-hidden
            className="absolute -left-[9999px] size-px overflow-hidden"
          >
            <input
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>

          {errors.items && (
            <p role="alert" className="text-sm text-red-700">
              {errors.items}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-xl bg-red-50 p-3 text-sm text-red-800"
            >
              {error}
            </p>
          )}
          <p className="text-xs text-neutral-600">
            Usaremos tu número solo para responderte sobre este pedido. No
            aparta las prendas: te escribiremos para confirmar.
          </p>

          <div className="sticky bottom-0 -mx-4 bg-white px-4 pb-1 pt-2">
            <Button type="submit" fullWidth disabled={pending}>
              {pending ? "Enviando…" : "Enviar solicitud"}
            </Button>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
