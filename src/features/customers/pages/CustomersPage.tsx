import { Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Chip } from "../../../components/ui/Chip";
import { EmptyState } from "../../../components/ui/EmptyState";
import { SearchInput } from "../../../components/ui/SearchInput";
import { Skeleton } from "../../../components/ui/Skeleton";
import { customerTagLabel } from "../../../domain/labels";
import { useOrders } from "../../orders/hooks";
import { useSettings } from "../../settings/hooks";
import { CustomerRow } from "../components/CustomerRow";
import { useCustomers } from "../hooks";
import { collectTags, filterCustomers, summarizeCustomers } from "../logic";

export function CustomersPage() {
  const customers = useCustomers();
  const orders = useOrders();
  const settings = useSettings();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);

  const all = customers.data ?? [];
  const tags = useMemo(() => collectTags(all), [all]);
  const summaries = useMemo(
    () => summarizeCustomers(orders.data ?? []),
    [orders.data],
  );
  const visible = useMemo(
    () => filterCustomers(all, query, tag),
    [all, query, tag],
  );

  return (
    <section className="space-y-3">
      <h1 className="text-xl font-bold">Clientes</h1>
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder="Buscar por nombre o teléfono"
      />
      {tags.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          <Chip selected={tag === null} onClick={() => setTag(null)}>
            Todos
          </Chip>
          {tags.map((t) => (
            <Chip
              key={t}
              selected={tag === t}
              onClick={() => setTag(tag === t ? null : t)}
            >
              {customerTagLabel(t)}
            </Chip>
          ))}
        </div>
      )}

      {customers.isPending ? (
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-[76px] w-full" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Users size={40} aria-hidden />}
          title={all.length === 0 ? "Aún no hay clientes" : "Sin resultados"}
          description={
            all.length === 0
              ? "Los clientes aparecerán aquí."
              : "Prueba con otro nombre, teléfono o etiqueta."
          }
          action={
            all.length > 0 ? (
              <button
                type="button"
                className="min-h-11 rounded-xl border border-neutral-300 bg-white px-4 font-medium"
                onClick={() => {
                  setQuery("");
                  setTag(null);
                }}
              >
                Limpiar filtros
              </button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-2">
          {visible.map((c) => (
            <CustomerRow
              key={c.id}
              customer={c}
              summary={summaries.get(c.id)}
              currency={settings.data?.currency ?? "USD"}
              locale={settings.data?.locale ?? "es"}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
