import { type FormEvent, useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { Input } from "../../../components/ui/Input";
import { DuplicatePhoneError, InvalidPhoneError } from "../../../data";
import { customerTagLabel } from "../../../domain/labels";
import type { Customer } from "../../../domain/schemas";
import { useSaveCustomer } from "../hooks";

/** Etiquetas de un toque; las libres ya existentes del cliente se conservan. */
const QUICK_TAGS = [
  "mayorista",
  "frecuente",
  "envio_nacional",
  "minorista",
  "vip",
] as const;
const QUICK_SIZES = ["XS", "S", "M", "L", "XL", "28", "30", "32", "34", "36"];
const NOTES_PLACEHOLDER =
  "Dirección o referencia de envío (calle, barrio, punto de referencia, agencia)";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Si se pasa, el sheet edita a ese cliente; si no, crea uno nuevo. */
  customer?: Customer;
  /** Nombre inicial al crear (ej. lo escrito en el buscador del cotizador). */
  initialName?: string;
  /** Teléfono inicial al crear (ej. el de una solicitud del catálogo). */
  initialPhone?: string;
  onSaved?: (customer: Customer) => void;
  /** Ante un teléfono duplicado, ofrece abrir al cliente existente. */
  onOpenExisting?: (customer: Customer) => void;
};

export function CustomerSheet({ open, onClose, ...rest }: Props) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={rest.customer ? "Editar cliente" : "Nuevo cliente"}
    >
      <CustomerForm onClose={onClose} {...rest} />
    </BottomSheet>
  );
}

function CustomerForm({
  customer,
  initialName = "",
  initialPhone = "",
  onClose,
  onSaved,
  onOpenExisting,
}: Omit<Props, "open">) {
  const save = useSaveCustomer();
  const [name, setName] = useState(customer?.name ?? initialName);
  const [phone, setPhone] = useState(customer?.phone ?? initialPhone);
  const [size, setSize] = useState(customer?.usualSize ?? "");
  const [tags, setTags] = useState<string[]>(customer?.tags ?? []);
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [nameError, setNameError] = useState<string>();
  const [phoneError, setPhoneError] = useState<string>();
  const [duplicate, setDuplicate] = useState<Customer>();

  const allTags = [
    ...QUICK_TAGS,
    ...tags.filter((t) => !(QUICK_TAGS as readonly string[]).includes(t)),
  ];
  const toggleTag = (tag: string) =>
    setTags((cur) =>
      cur.includes(tag) ? cur.filter((t) => t !== tag) : [...cur, tag],
    );
  const sizes =
    size && !QUICK_SIZES.includes(size) ? [...QUICK_SIZES, size] : QUICK_SIZES;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setDuplicate(undefined);
    const trimmedName = name.trim();
    setNameError(trimmedName ? undefined : "Escribe el nombre");
    setPhoneError(phone.trim() ? undefined : "Escribe el teléfono");
    if (!trimmedName || !phone.trim()) return;

    save.mutate(
      {
        id: customer?.id,
        name: trimmedName,
        phone,
        usualSize: size || undefined,
        tags,
        notes: notes.trim() || undefined,
      },
      {
        onSuccess: (saved) => {
          onSaved?.(saved);
          onClose();
        },
        onError: (err) => {
          if (err instanceof DuplicatePhoneError) setDuplicate(err.existing);
          else if (err instanceof InvalidPhoneError)
            setPhoneError("Teléfono inválido");
          else setPhoneError("No se pudo guardar. Intenta de nuevo.");
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Input
        label="Nombre"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={nameError}
        autoComplete="off"
        autoFocus={!customer}
      />
      <Input
        label="Teléfono"
        type="tel"
        inputMode="tel"
        value={phone}
        onChange={(e) => {
          setPhone(e.target.value);
          setDuplicate(undefined);
        }}
        error={phoneError}
        autoComplete="off"
      />
      {duplicate && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"
        >
          <span>Ya existe: {duplicate.name}</span>
          {onOpenExisting && (
            <Button
              variant="secondary"
              onClick={() => {
                onOpenExisting(duplicate);
                onClose();
              }}
            >
              Abrir
            </Button>
          )}
        </div>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-neutral-700">
          Talla habitual
        </legend>
        <div className="flex flex-wrap gap-2">
          {sizes.map((s) => (
            <Chip
              key={s}
              selected={size === s}
              onClick={() => setSize(size === s ? "" : s)}
            >
              {s}
            </Chip>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-neutral-700">
          Etiquetas
        </legend>
        <div className="flex flex-wrap gap-2">
          {allTags.map((t) => (
            <Chip
              key={t}
              selected={tags.includes(t)}
              onClick={() => toggleTag(t)}
            >
              {customerTagLabel(t)}
            </Chip>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1">
        <label
          htmlFor="customer-notes"
          className="text-sm font-medium text-neutral-700"
        >
          Notas
        </label>
        <textarea
          id="customer-notes"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={NOTES_PLACEHOLDER}
          className="rounded-xl border border-neutral-300 bg-white px-4 py-3 text-base outline-none focus:ring-2 focus:ring-pink-500"
        />
      </div>

      <div className="sticky bottom-0 -mx-4 bg-white px-4 pt-2">
        <Button type="submit" fullWidth disabled={save.isPending}>
          {save.isPending ? "Guardando…" : "Guardar cliente"}
        </Button>
      </div>
    </form>
  );
}
