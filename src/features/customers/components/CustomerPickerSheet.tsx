import { UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { SearchInput } from "../../../components/ui/SearchInput";
import { customerTagLabel } from "../../../domain/labels";
import type { Customer } from "../../../domain/schemas";
import { filterCustomers } from "../logic";

/** Sheet para elegir un cliente existente (buscar) o pedir crear uno nuevo. */
export function CustomerPickerSheet({
  open,
  customers,
  loading,
  onClose,
  onSelect,
  onCreate,
}: {
  open: boolean;
  customers: Customer[];
  loading: boolean;
  onClose: () => void;
  onSelect: (customer: Customer) => void;
  onCreate: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const results = useMemo(
    () => filterCustomers(customers, query, null),
    [customers, query],
  );

  return (
    <BottomSheet open={open} onClose={onClose} title="Elegir cliente">
      <div className="flex flex-col gap-3">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Buscar por nombre o teléfono"
        />
        <Button
          variant="secondary"
          fullWidth
          onClick={() => onCreate(query.trim())}
        >
          <UserPlus size={20} aria-hidden /> Nuevo cliente
          {query.trim() ? `: ${query.trim()}` : ""}
        </Button>
        {loading ? (
          <p className="text-sm text-neutral-600">Cargando…</p>
        ) : results.length === 0 ? (
          <p className="py-4 text-center text-sm text-neutral-600">
            No hay clientes con esa búsqueda.
          </p>
        ) : (
          <ul className="flex max-h-[50dvh] flex-col overflow-y-auto">
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onSelect(c)}
                  className="flex min-h-14 w-full flex-col justify-center border-b border-neutral-100 text-left active:bg-neutral-50"
                >
                  <span className="font-semibold">{c.name}</span>
                  <span className="text-xs text-neutral-600">
                    {c.phone}
                    {c.usualSize ? ` · Talla ${c.usualSize}` : ""}
                    {c.tags.length > 0
                      ? ` · ${c.tags.map(customerTagLabel).join(", ")}`
                      : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </BottomSheet>
  );
}
