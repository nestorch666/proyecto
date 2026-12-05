import { Plus, Shirt, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { EmptyState } from "../../../components/ui/EmptyState";
import { SearchInput } from "../../../components/ui/SearchInput";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useSettings } from "../../settings/hooks";
import { CatalogFilters } from "../components/CatalogFilters";
import { ProductCard } from "../components/ProductCard";
import { useProducts } from "../hooks";
import {
  availableCategories,
  availableColors,
  availableSizes,
  EMPTY_FILTERS,
  type CatalogFilters as Filters,
  filterProducts,
  hasActiveFilters,
  sheetFilterCount,
} from "../logic";

export function CatalogPage() {
  const { data, isPending, isError, refetch } = useProducts();
  const { data: settings } = useSettings();
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [sheetOpen, setSheetOpen] = useState(false);

  const patch = (p: Partial<Filters>) => setFilters((f) => ({ ...f, ...p }));
  const items = data ?? [];
  const sizes = useMemo(() => availableSizes(items), [items]);
  const categories = useMemo(() => availableCategories(items), [items]);
  const colors = useMemo(() => availableColors(items), [items]);
  const results = useMemo(
    () => filterProducts(items, filters),
    [items, filters],
  );
  const sheetCount = sheetFilterCount(filters);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Catálogo</h1>
        <Link
          to="/catalogo/nuevo"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-pink-600 px-4 text-sm font-semibold text-white active:bg-pink-800"
        >
          <Plus size={18} aria-hidden />
          Nueva prenda
        </Link>
      </div>

      <div className="sticky top-14 z-10 -mx-4 space-y-2 bg-white px-4 pb-2 pt-1">
        <div className="flex gap-2">
          <SearchInput
            className="flex-1"
            placeholder="Buscar prenda o categoría"
            value={filters.query}
            onChange={(query) => patch({ query })}
          />
          <button
            type="button"
            aria-label={
              sheetCount ? `Filtros (${sheetCount} activos)` : "Filtros"
            }
            onClick={() => setSheetOpen(true)}
            className={`relative flex size-12 shrink-0 items-center justify-center rounded-xl border ${
              sheetCount
                ? "border-pink-600 bg-pink-50 text-pink-700"
                : "border-neutral-300 bg-white text-neutral-700"
            }`}
          >
            <SlidersHorizontal size={20} aria-hidden />
            {sheetCount > 0 && (
              <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-pink-600 text-xs font-bold text-white">
                {sheetCount}
              </span>
            )}
          </button>
        </div>

        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          <Chip
            selected={filters.size === ""}
            onClick={() => patch({ size: "" })}
          >
            Todas
          </Chip>
          {sizes.map((s) => (
            <Chip
              key={s}
              selected={filters.size === s}
              onClick={() => patch({ size: filters.size === s ? "" : s })}
            >
              {s}
            </Chip>
          ))}
        </div>

        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-medium">
          Solo con stock disponible
          <input
            type="checkbox"
            role="switch"
            aria-checked={filters.onlyInStock}
            checked={filters.onlyInStock}
            onChange={(e) => patch({ onlyInStock: e.target.checked })}
            className="h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-neutral-300 transition-colors checked:bg-pink-600 relative before:absolute before:left-0.5 before:top-0.5 before:size-6 before:rounded-full before:bg-white before:transition-transform checked:before:translate-x-5"
          />
        </label>
      </div>

      {isPending ? (
        <div className="grid grid-cols-2 gap-3" aria-busy="true">
          {["a", "b", "c", "d"].map((k) => (
            <Skeleton key={k} className="h-64 w-full rounded-2xl" />
          ))}
        </div>
      ) : isError ? (
        <EmptyState
          title="No se pudo cargar el catálogo"
          action={<Button onClick={() => refetch()}>Reintentar</Button>}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Shirt size={40} aria-hidden />}
          title="Aún no tienes prendas"
          description="Agrega la primera para empezar a cotizar."
          action={
            <Link
              to="/catalogo/nuevo"
              className="inline-flex min-h-12 items-center rounded-xl bg-pink-600 px-5 font-semibold text-white"
            >
              Nueva prenda
            </Link>
          }
        />
      ) : results.length === 0 ? (
        <EmptyState
          icon={<Shirt size={40} aria-hidden />}
          title="Sin resultados"
          description="Prueba con otra búsqueda o quita filtros."
          action={
            hasActiveFilters(filters) ? (
              <Button onClick={() => setFilters(EMPTY_FILTERS)}>
                Limpiar filtros
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {results.map((item) => (
            <li key={item.product.id} className="flex">
              <div className="flex w-full flex-col [&>a]:flex-1">
                <ProductCard
                  item={item}
                  currency={settings?.currency}
                  locale={settings?.locale}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <CatalogFilters
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        filters={filters}
        onChange={patch}
        categories={categories}
        colors={colors}
      />
    </section>
  );
}
