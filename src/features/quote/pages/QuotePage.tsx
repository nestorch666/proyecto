import { Send, Trash2, UserPlus, UserRound, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { IconButton } from "../../../components/ui/IconButton";
import { SearchInput } from "../../../components/ui/SearchInput";
import { useToast } from "../../../components/ui/toastContext";
import {
  InvalidPaymentError,
  OrderTransitionError,
  type ProductWithVariants,
} from "../../../data";
import { customerTagLabel } from "../../../domain/labels";
import type { Customer } from "../../../domain/schemas";
import { useProducts } from "../../catalog/hooks";
import { CustomerSheet } from "../../customers/components/CustomerSheet";
import { useCustomers } from "../../customers/hooks";
import { filterCustomers } from "../../customers/logic";
import { useCreateOrder } from "../../orders/hooks";
import { orderPath } from "../../orders/paths";
import { useSettings } from "../../settings/hooks";
import { ProductPicker } from "../components/ProductPicker";
import { QuoteMessagePreview } from "../components/QuoteMessagePreview";
import { QuoteSummary } from "../components/QuoteSummary";
import { type SaveExtra, SaveOrderSheet } from "../components/SaveOrderSheet";
import { VariantPicker } from "../components/VariantPicker";
import {
  describeStockShortage,
  type SaveMode,
  summarizeDraft,
  toCreateOrderInput,
} from "../logic";
import { useQuoteStore } from "../store";

export function QuotePage() {
  const toast = useToast();
  const navigate = useNavigate();
  const createOrder = useCreateOrder();
  const [params, setParams] = useSearchParams();
  const products = useProducts();
  const customers = useCustomers();
  const settings = useSettings();

  const draft = useQuoteStore();
  const summary = useMemo(
    () =>
      summarizeDraft({
        customer: draft.customer,
        lines: draft.lines,
        deliveryFee: draft.deliveryFee,
        discount: draft.discount,
      }),
    [draft.customer, draft.lines, draft.deliveryFee, draft.discount],
  );

  const [messageOpen, setMessageOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [customerOpen, setCustomerOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState<string>();
  const [variantItem, setVariantItem] = useState<ProductWithVariants | null>(
    null,
  );
  // Cambia cuando el borrador se reinicia desde fuera: remonta los campos de texto.
  const [resetKey, setResetKey] = useState(0);

  const money = {
    currency: settings.data?.currency,
    locale: settings.data?.locale,
  };
  const defaultDelivery = settings.data?.defaultDeliveryFee ?? 0;

  // Enlaces desde la ficha de cliente (?cliente=) y el detalle de prenda (?producto=).
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    const customerId = params.get("cliente");
    const productId = params.get("producto");
    if (!customerId && !productId) return;
    if (customers.isLoading || products.isLoading || settings.isLoading) return;
    handled.current = true;

    const customer = customers.data?.find((c) => c.id === customerId);
    const product = products.data?.find((p) => p.product.id === productId);
    if (customer) {
      draft.startWithCustomer(customer, defaultDelivery);
      setResetKey((k) => k + 1);
    }
    if (product) {
      if (!customer && draft.lines.length === 0 && draft.deliveryFee === 0)
        draft.setDeliveryFee(defaultDelivery);
      setVariantItem(product);
    }
    setParams({}, { replace: true });
  }, [
    params,
    setParams,
    customers,
    products,
    settings,
    draft,
    defaultDelivery,
  ]);

  const addVariant = (item: ProductWithVariants, variantId: string) => {
    const variant = item.variants.find((v) => v.id === variantId);
    if (!variant) return;
    const ok = draft.addItem(item.product, variant);
    if (ok) {
      setVariantItem(null);
      toast.show(
        `${item.product.name} · ${variant.size} ${variant.color} agregada`,
      );
    } else {
      toast.show("No hay más stock de esa variante");
    }
  };

  const clear = () => {
    draft.reset();
    if (defaultDelivery > 0) draft.setDeliveryFee(defaultDelivery);
    setResetKey((k) => k + 1);
  };

  const SAVED_LABEL: Record<SaveMode, string> = {
    quoted: "guardado como cotizado",
    reserved: "apartado",
    delivered: "marcado como entregado",
  };

  const save = async (mode: SaveMode, extra?: SaveExtra) => {
    setSaveError(undefined);
    try {
      const order = await createOrder.mutateAsync(
        toCreateOrderInput(draft, mode, extra),
      );
      setSaveOpen(false);
      clear();
      toast.show(`Pedido ${order.number} ${SAVED_LABEL[mode]}`);
      navigate(orderPath(order.id));
    } catch (err) {
      if (
        err instanceof OrderTransitionError &&
        err.detail.code === "insufficient_stock"
      ) {
        setSaveError(describeStockShortage(err.detail.shortages, draft.lines));
      } else if (err instanceof InvalidPaymentError) {
        setSaveError(err.message);
      } else {
        setSaveError("No se pudo guardar el pedido. Intenta de nuevo.");
      }
    }
  };

  const hasContent = draft.lines.length > 0 || draft.customer !== null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Cotizar</h1>
        {hasContent && (
          <Button variant="ghost" className="min-h-11 px-3" onClick={clear}>
            <Trash2 size={18} aria-hidden /> Limpiar
          </Button>
        )}
      </div>

      <CustomerField
        customer={draft.customer}
        wholesale={summary.wholesale}
        onOpen={() => setCustomerOpen(true)}
        onClear={() => draft.setCustomer(null)}
      />

      <QuoteSummary
        key={resetKey}
        summary={summary}
        deliveryFee={draft.deliveryFee}
        discount={draft.discount}
        {...money}
        onQty={draft.setQty}
        onRemove={draft.removeItem}
        onDeliveryFee={draft.setDeliveryFee}
        onDiscount={draft.setDiscount}
        action={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="px-3"
              aria-label="Enviar por WhatsApp"
              disabled={summary.lines.length === 0 || !settings.data}
              onClick={() => setMessageOpen(true)}
            >
              <Send size={18} aria-hidden /> Enviar
            </Button>
            <Button
              className="px-4"
              disabled={summary.lines.length === 0 || !settings.data}
              onClick={() => {
                setSaveError(undefined);
                setSaveOpen(true);
              }}
            >
              Guardar
            </Button>
          </div>
        }
      />

      <section aria-labelledby="add-title" className="flex flex-col gap-2">
        <h2 id="add-title" className="text-base font-semibold">
          Agregar prenda
        </h2>
        <ProductPicker
          items={products.data}
          loading={products.isLoading}
          {...money}
          onSelect={setVariantItem}
        />
      </section>

      {settings.data && (
        <QuoteMessagePreview
          open={messageOpen}
          onClose={() => setMessageOpen(false)}
          summary={summary}
          customer={draft.customer}
          settings={settings.data}
        />
      )}

      {settings.data && (
        <SaveOrderSheet
          open={saveOpen}
          onClose={() => setSaveOpen(false)}
          total={summary.pricing.total}
          hasCustomer={draft.customer !== null}
          reservationDays={settings.data.reservationDays}
          {...money}
          pending={createOrder.isPending}
          error={saveError}
          onSave={save}
        />
      )}

      <VariantPicker
        item={variantItem}
        usualSize={draft.customer?.usualSize}
        lines={draft.lines}
        onPick={addVariant}
        onClose={() => setVariantItem(null)}
      />

      <CustomerPickerSheet
        open={customerOpen}
        customers={customers.data ?? []}
        loading={customers.isLoading}
        onClose={() => setCustomerOpen(false)}
        onSelect={(c) => {
          draft.setCustomer(c);
          setCustomerOpen(false);
        }}
        onCreate={(name) => {
          setCustomerOpen(false);
          setNewCustomerName(name);
        }}
      />

      <CustomerSheet
        open={newCustomerName !== undefined}
        initialName={newCustomerName}
        onClose={() => setNewCustomerName(undefined)}
        onSaved={(c) => draft.setCustomer(c)}
        onOpenExisting={(c) => draft.setCustomer(c)}
      />
    </section>
  );
}

function CustomerField({
  customer,
  wholesale,
  onOpen,
  onClear,
}: {
  customer: Customer | null;
  wholesale: boolean;
  onOpen: () => void;
  onClear: () => void;
}) {
  if (!customer) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-14 items-center gap-3 rounded-xl border border-dashed border-pink-300 bg-pink-50 px-4 text-left font-medium text-pink-800 active:bg-pink-100"
      >
        <UserRound size={22} aria-hidden /> Elegir cliente (opcional)
      </button>
    );
  }
  return (
    <div className="flex items-center gap-1 rounded-xl border border-neutral-200 py-1 pl-4 pr-1">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-12 min-w-0 flex-1 flex-col justify-center text-left"
      >
        <span className="truncate font-semibold">{customer.name}</span>
        <span className="flex flex-wrap gap-1 text-xs text-neutral-600">
          {customer.usualSize && <span>Talla {customer.usualSize}</span>}
          {wholesale && <Badge tone="info">Mayorista</Badge>}
        </span>
      </button>
      <IconButton label="Quitar cliente" onClick={onClear}>
        <X size={20} aria-hidden />
      </IconButton>
    </div>
  );
}

function CustomerPickerSheet({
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
