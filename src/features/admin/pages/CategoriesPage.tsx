import { ArrowLeft, Pencil, Tags } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { EmptyState } from "../../../components/ui/EmptyState";
import { IconButton } from "../../../components/ui/IconButton";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useToast } from "../../../components/ui/toastContext";
import { useProducts, useRenameCategory } from "../../catalog/hooks";
import {
  type AttributeRow,
  type CategoryRow,
  categoryRows,
  checkCategoryRename,
  colorRows,
  sizeRows,
} from "../logic";

type Tab = "categories" | "sizes" | "colors";

const TABS: { id: Tab; label: string }[] = [
  { id: "categories", label: "Categorías" },
  { id: "sizes", label: "Tallas" },
  { id: "colors", label: "Colores" },
];

/**
 * Categorías, tallas y colores del catálogo (11.4). Las categorías se renombran en bloque
 * (todas sus prendas a la vez); tallas y colores se editan en cada prenda.
 */
export function CategoriesPage() {
  const navigate = useNavigate();
  const products = useProducts();
  const [tab, setTab] = useState<Tab>("categories");
  const [renaming, setRenaming] = useState<CategoryRow | null>(null);
  const items = products.data ?? [];
  const categories = useMemo(() => categoryRows(items), [items]);
  const sizes = useMemo(() => sizeRows(items), [items]);
  const colors = useMemo(() => colorRows(items), [items]);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <IconButton label="Volver" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} aria-hidden />
        </IconButton>
        <h1 className="flex-1 text-xl font-bold">Categorías y variantes</h1>
      </div>

      <div
        role="tablist"
        aria-label="Ver"
        className="grid grid-cols-3 gap-1 rounded-xl bg-neutral-100 p-1"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 rounded-lg text-sm font-semibold ${
              tab === t.id
                ? "bg-white text-pink-700 shadow-sm"
                : "text-neutral-700"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {products.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {["a", "b", "c"].map((k) => (
            <Skeleton key={k} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Tags size={40} aria-hidden />}
          title="Aún no tienes prendas"
          description="Las categorías, tallas y colores salen de tus prendas."
          action={
            <Link
              to="/catalogo/nuevo"
              className="inline-flex min-h-12 items-center rounded-xl bg-pink-600 px-5 font-semibold text-white"
            >
              Nueva prenda
            </Link>
          }
        />
      ) : tab === "categories" ? (
        <ul className="flex flex-col gap-2">
          {categories.map((c) => (
            <li
              key={c.name}
              className="flex min-h-14 items-center gap-2 rounded-xl border border-neutral-200 pl-3"
            >
              <div className="min-w-0 flex-1 py-2">
                <p className="truncate font-semibold">{c.name}</p>
                <p className="text-xs text-neutral-600">
                  {c.products} {c.products === 1 ? "prenda" : "prendas"} ·{" "}
                  {c.active} {c.active === 1 ? "publicada" : "publicadas"} ·{" "}
                  {c.units} {c.units === 1 ? "unidad" : "unidades"}
                </p>
              </div>
              <IconButton
                label={`Renombrar ${c.name}`}
                onClick={() => setRenaming(c)}
              >
                <Pencil size={18} aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p className="text-sm text-neutral-600">
            Para agregar o quitar {tab === "sizes" ? "tallas" : "colores"},
            edita cada prenda.
          </p>
          <AttributeList rows={tab === "sizes" ? sizes : colors} />
        </>
      )}

      {renaming && (
        <RenameSheet
          category={renaming}
          existing={categories.map((c) => c.name)}
          onClose={() => setRenaming(null)}
        />
      )}
    </section>
  );
}

function AttributeList({ rows }: { rows: AttributeRow[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li
          key={r.value}
          className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-neutral-200 px-3 py-2"
        >
          <span className="font-semibold">{r.value}</span>
          <span className="text-right text-xs text-neutral-600">
            {r.products} {r.products === 1 ? "prenda" : "prendas"} · {r.units}{" "}
            {r.units === 1 ? "unidad" : "unidades"}
            {r.units === 0 && (
              <span className="ml-1 font-semibold text-red-700">· agotada</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function RenameSheet({
  category,
  existing,
  onClose,
}: {
  category: CategoryRow;
  existing: string[];
  onClose: () => void;
}) {
  const toast = useToast();
  const rename = useRenameCategory();
  const [value, setValue] = useState(category.name);
  const [error, setError] = useState<string>();
  const check = checkCategoryRename(category.name, value, existing);

  const submit = () => {
    if (!check.ok) {
      setError(check.error);
      return;
    }
    rename.mutate(
      { from: category.name, to: check.to },
      {
        onSuccess: ({ updated }) => {
          toast.show(
            `${updated} ${updated === 1 ? "prenda movida" : "prendas movidas"} a ${check.to}`,
          );
          onClose();
        },
        onError: () => toast.show("No se pudo renombrar la categoría"),
      },
    );
  };

  return (
    <BottomSheet open onClose={onClose} title={`Renombrar ${category.name}`}>
      <form
        className="flex flex-col gap-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input
          label="Nuevo nombre"
          value={value}
          maxLength={60}
          onChange={(e) => {
            setValue(e.target.value);
            setError(undefined);
          }}
          error={error}
          hint={`Cambia en ${category.products} ${category.products === 1 ? "prenda" : "prendas"}.`}
        />
        {check.ok && check.merges && (
          <p
            role="status"
            className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900"
          >
            Ya existe “{check.to}”: las prendas se juntarán en esa categoría.
          </p>
        )}
        <Button type="submit" fullWidth disabled={rename.isPending}>
          {rename.isPending ? "Guardando…" : "Guardar"}
        </Button>
      </form>
    </BottomSheet>
  );
}
