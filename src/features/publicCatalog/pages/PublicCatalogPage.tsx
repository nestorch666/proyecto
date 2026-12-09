import { SearchX, ShoppingBag, StoreIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { EmptyState } from "../../../components/ui/EmptyState";
import { SearchInput } from "../../../components/ui/SearchInput";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useToast } from "../../../components/ui/toastContext";
import { NotFoundError, RateLimitError } from "../../../data";
import { CATALOG_PRICE_NOTE } from "../../../domain/labels";
import type { CatalogRequest, PublicProduct } from "../../../domain/schemas";
import {
  buildCatalogRequestMessage,
  buildWhatsAppUrl,
} from "../../../lib/whatsapp";
import { PublicProductCard } from "../components/PublicProductCard";
import { PublicProductSheet } from "../components/PublicProductSheet";
import {
  type Receipt,
  type SelectionRow,
  SelectionSheet,
} from "../components/SelectionSheet";
import { usePublicCatalog, useSubmitCatalogRequest } from "../hooks";
import {
  describeQuantity,
  describeUnits,
  EMPTY_PUBLIC_FILTERS,
  filterPublicProducts,
  indexCatalog,
  publicSizes,
  SELECTION_LIMIT_MESSAGE,
  totalUnits,
} from "../logic";
import { useSelection } from "../useSelection";

const SEND_ERROR =
  "No pudimos enviar tu solicitud. Revisa tu conexión e inténtalo de nuevo.";

export function PublicCatalogPage() {
  const { slug = "" } = useParams();
  const catalog = usePublicCatalog(slug);
  const submit = useSubmitCatalogRequest(slug);
  const selection = useSelection(slug);
  const toast = useToast();

  const [filters, setFilters] = useState(EMPTY_PUBLIC_FILTERS);
  const [opened, setOpened] = useState<PublicProduct | null>(null);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const data = catalog.data;
  const products = data?.products;

  useEffect(() => {
    if (!data) return;
    const previous = document.title;
    document.title = `${data.storeName} · Catálogo`;
    return () => {
      document.title = previous;
    };
  }, [data]);

  const index = useMemo(() => indexCatalog(products ?? []), [products]);
  const sizes = useMemo(() => publicSizes(products ?? []), [products]);
  const visible = useMemo(
    () => filterPublicProducts(products ?? [], filters),
    [products, filters],
  );

  // Prendas que ya no están en el catálogo (se borraron) se ignoran.
  const rows: SelectionRow[] = selection.items.flatMap((item, i) => {
    const info = index.get(item.variantId);
    return info ? [{ index: i, item, info }] : [];
  });
  const units = totalUnits(rows.map((r) => r.item));

  if (catalog.isPending) {
    return (
      <Page>
        <div className="p-4" aria-busy="true">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="mt-4 h-12 w-full" />
          <div className="mt-4 grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-52 w-full" />
            ))}
          </div>
        </div>
      </Page>
    );
  }

  if (catalog.isError || !data) {
    const unavailable = catalog.error instanceof NotFoundError;
    return (
      <Page>
        <EmptyState
          icon={<StoreIcon size={48} aria-hidden />}
          title={
            unavailable
              ? "Catálogo no disponible"
              : "No pudimos cargar el catálogo"
          }
          description={
            unavailable
              ? "Este link no está activo. Pídele a la tienda que te lo envíe de nuevo."
              : "Revisa tu conexión e inténtalo otra vez."
          }
          action={
            unavailable ? undefined : (
              <Button onClick={() => catalog.refetch()}>Reintentar</Button>
            )
          }
        />
      </Page>
    );
  }

  const add = (item: Parameters<typeof selection.add>[0]): boolean => {
    if (selection.add(item)) {
      // La barra de abajo ("Ver mi selección · N prendas") confirma el cambio.
      setOpened(null);
      return true;
    }
    toast.show(SELECTION_LIMIT_MESSAGE);
    return false;
  };

  const onSubmit = (request: CatalogRequest) => {
    setSendError(null);
    submit.mutate(request, {
      onSuccess: ({ orderNumber }) => {
        const message = buildCatalogRequestMessage({
          orderNumber,
          storeName: data.storeName,
          customerName: request.name,
          lines: rows.map(({ item, info }) => ({
            quantity: describeQuantity(item),
            name: info.product.name,
            size: info.variant.size,
            color: info.variant.color,
          })),
        });
        setReceipt({
          orderNumber,
          whatsappUrl: data.whatsappPhone
            ? buildWhatsAppUrl(message, data.whatsappPhone)
            : null,
        });
        selection.clear();
      },
      onError: (error) =>
        setSendError(
          error instanceof NotFoundError
            ? "Este catálogo ya no está disponible."
            : error instanceof RateLimitError
              ? error.message
              : SEND_ERROR,
        ),
    });
  };

  const hasFilters = filters.query !== "" || filters.size !== "";

  return (
    <Page>
      <header className="sticky top-0 z-10 flex flex-col gap-2 border-b border-neutral-200 bg-white px-4 pb-3 pt-4">
        <h1 className="text-xl font-bold">{data.storeName}</h1>
        <p className="text-sm text-neutral-600">{CATALOG_PRICE_NOTE}</p>
        <SearchInput
          value={filters.query}
          onChange={(query) => setFilters((f) => ({ ...f, query }))}
          placeholder="Buscar prenda…"
        />
        {sizes.length > 0 && (
          <fieldset
            aria-label="Filtrar por talla"
            className="m-0 -mx-4 flex min-w-0 gap-2 overflow-x-auto border-0 px-4 pb-1"
          >
            <Chip
              className="shrink-0"
              selected={filters.size === ""}
              onClick={() => setFilters((f) => ({ ...f, size: "" }))}
            >
              Todas
            </Chip>
            {sizes.map((size) => (
              <Chip
                key={size}
                className="shrink-0"
                selected={filters.size === size}
                aria-label={`Talla ${size}`}
                onClick={() => setFilters((f) => ({ ...f, size }))}
              >
                {size}
              </Chip>
            ))}
          </fieldset>
        )}
      </header>

      <main className="flex-1 px-4 py-3">
        {data.products.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag size={48} aria-hidden />}
            title="Aún no hay prendas"
            description="Vuelve pronto: la tienda está preparando su catálogo."
          />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<SearchX size={48} aria-hidden />}
            title="Sin resultados"
            description="Prueba con otra búsqueda o talla."
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => setFilters(EMPTY_PUBLIC_FILTERS)}
                >
                  Limpiar filtros
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0">
            {visible.map((product) => (
              <li key={product.id} className="contents">
                <PublicProductCard
                  product={product}
                  currency={data.currency}
                  locale={data.locale}
                  onOpen={setOpened}
                />
              </li>
            ))}
          </ul>
        )}
      </main>

      {rows.length > 0 && (
        <div className="sticky bottom-0 z-10 border-t border-neutral-200 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          <Button
            fullWidth
            onClick={() => {
              setReceipt(null);
              setSendError(null);
              setSelectionOpen(true);
            }}
          >
            Ver mi selección · {describeUnits(units)}
          </Button>
        </div>
      )}

      <PublicProductSheet
        product={opened}
        currency={data.currency}
        locale={data.locale}
        onAdd={add}
        onClose={() => setOpened(null)}
      />
      <SelectionSheet
        open={selectionOpen}
        onClose={() => setSelectionOpen(false)}
        storeName={data.storeName}
        rows={rows}
        receipt={receipt}
        pending={submit.isPending}
        error={sendError}
        onSetCount={selection.setCount}
        onSubmit={onSubmit}
        onBot={() => {
          setReceipt({ orderNumber: "", whatsappUrl: null });
          selection.clear();
        }}
        onKeepBrowsing={() => {
          setSelectionOpen(false);
          setReceipt(null);
        }}
      />
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-white">
      {children}
    </div>
  );
}
