import { ImageOff } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState } from "../../../components/ui/EmptyState";
import { Money } from "../../../components/ui/Money";
import { SearchInput } from "../../../components/ui/SearchInput";
import { Skeleton } from "../../../components/ui/Skeleton";
import type { ProductWithVariants } from "../../../data";
import {
  EMPTY_FILTERS,
  filterProducts,
  summarizeProduct,
} from "../../catalog/logic";

type Props = {
  items: ProductWithVariants[] | undefined;
  loading: boolean;
  currency?: string;
  locale?: string;
  onSelect: (item: ProductWithVariants) => void;
  /** `false` (consultas) muestra también las prendas agotadas. Por defecto solo con stock. */
  onlyInStock?: boolean;
  placeholder?: string;
};

/** Buscador de prendas siempre visible; solo muestra las que tienen stock. */
export function ProductPicker({
  items,
  loading,
  currency,
  locale,
  onSelect,
  onlyInStock = true,
  placeholder = "Buscar prenda para agregar",
}: Props) {
  const [query, setQuery] = useState("");
  const results = useMemo(
    () =>
      filterProducts(items ?? [], {
        ...EMPTY_FILTERS,
        query,
        onlyInStock,
      }),
    [items, query, onlyInStock],
  );

  return (
    <div className="flex flex-col gap-2">
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder={placeholder}
      />
      {loading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : results.length === 0 ? (
        <EmptyState
          title="Sin resultados"
          description={
            onlyInStock
              ? "Prueba con otro nombre o categoría. Las prendas agotadas no se muestran."
              : "Prueba con otro nombre o categoría."
          }
        />
      ) : (
        <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto overscroll-contain">
          {results.map((item) => {
            const { product } = item;
            const { totalStock } = summarizeProduct(item);
            return (
              <li key={product.id}>
                <button
                  type="button"
                  onClick={() => onSelect(item)}
                  className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-neutral-200 bg-white p-2 text-left active:bg-neutral-50"
                >
                  <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-neutral-100 text-neutral-400">
                    {product.photoUrl ? (
                      <img
                        src={product.photoUrl}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    ) : (
                      <ImageOff size={20} aria-hidden />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {product.name}
                    </span>
                    <span className="block text-xs text-neutral-600">
                      {product.category} ·{" "}
                      {totalStock === 0 ? "Agotado" : `${totalStock} en stock`}
                    </span>
                  </span>
                  <Money
                    cents={product.price}
                    currency={currency}
                    locale={locale}
                    className="text-sm font-bold"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
