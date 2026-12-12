import { Plus, Upload, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { EmptyState } from "../../../components/ui/EmptyState";
import { SearchInput } from "../../../components/ui/SearchInput";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useToast } from "../../../components/ui/toastContext";
import { customerTagLabel } from "../../../domain/labels";
import { useOrders } from "../../orders/hooks";
import { CsvImport } from "../../settings/components/CsvImport";
import { useSettings } from "../../settings/hooks";
import { CustomerRow } from "../components/CustomerRow";
import { CustomerSheet } from "../components/CustomerSheet";
import { useCustomers } from "../hooks";
import { collectTags, filterCustomers, summarizeCustomers } from "../logic";

export function CustomersPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const customers = useCustomers();
  const orders = useOrders();
  const settings = useSettings();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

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
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Clientes</h1>
        <div className="flex items-center gap-2">
          {/* 11.4: importar clientes es de todo el personal (antes solo en Ajustes). */}
          <button
            type="button"
            aria-label="Importar clientes desde CSV"
            onClick={() => setImportOpen(true)}
            className="flex size-11 items-center justify-center rounded-xl border border-neutral-300 text-neutral-700 active:bg-neutral-100"
          >
            <Upload size={18} aria-hidden />
          </button>
          <Button className="min-h-11 px-4" onClick={() => setNewOpen(true)}>
            <Plus size={18} aria-hidden /> Nuevo cliente
          </Button>
        </div>
      </div>
      {importOpen && (
        <CsvImport kind="customers" open onClose={() => setImportOpen(false)} />
      )}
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
              ? "Agrega tu primer cliente para cotizar y escribirle por WhatsApp."
              : "Prueba con otro nombre, teléfono o etiqueta."
          }
          action={
            all.length === 0 ? (
              <Button onClick={() => setNewOpen(true)}>
                <Plus size={18} aria-hidden /> Nuevo cliente
              </Button>
            ) : (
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
            )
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
      <CustomerSheet
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onSaved={(c) => toast.show(`Cliente ${c.name} guardado`)}
        onOpenExisting={(c) => navigate(`/clientes/${c.id}`)}
      />
    </section>
  );
}
