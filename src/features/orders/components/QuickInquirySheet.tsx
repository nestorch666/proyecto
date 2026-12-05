import { UserRound, X } from "lucide-react";
import { useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { IconButton } from "../../../components/ui/IconButton";
import { useToast } from "../../../components/ui/toastContext";
import type { ProductWithVariants } from "../../../data";
import type { Customer, Order } from "../../../domain/schemas";
import { useProducts } from "../../catalog/hooks";
import { CustomerPickerSheet } from "../../customers/components/CustomerPickerSheet";
import { CustomerSheet } from "../../customers/components/CustomerSheet";
import { useCustomers } from "../../customers/hooks";
import { ProductPicker } from "../../quote/components/ProductPicker";
import { VariantPicker } from "../../quote/components/VariantPicker";
import { useSettings } from "../../settings/hooks";
import { useCreateOrder } from "../hooks";

type Props = {
  open: boolean;
  onClose: () => void;
  onCreated?: (order: Order) => void;
};

/**
 * Registro de una consulta en 3 toques: abrir, elegir prenda, elegir talla y color.
 * El cliente es opcional. Se muestran también las tallas agotadas: preguntar por lo
 * que no hay es justo lo que más interesa anotar (y no mueve stock).
 */
export function QuickInquirySheet({ open, onClose, onCreated }: Props) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Registrar consulta">
      <InquiryFlow onClose={onClose} onCreated={onCreated} />
    </BottomSheet>
  );
}

/** Se monta al abrir el sheet, así cada consulta parte de cero. */
function InquiryFlow({ onClose, onCreated }: Omit<Props, "open">) {
  const toast = useToast();
  const products = useProducts();
  const customers = useCustomers();
  const settings = useSettings();
  const createOrder = useCreateOrder();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState<string>();
  const [item, setItem] = useState<ProductWithVariants | null>(null);
  const [error, setError] = useState<string>();

  const register = (_picked: ProductWithVariants, variantId: string) => {
    if (createOrder.isPending) return;
    setError(undefined);
    createOrder.mutate(
      {
        customerId: customer?.id,
        channel: "whatsapp",
        items: [{ variantId, qty: 1 }],
        status: "inquiry",
      },
      {
        onSuccess: (order) => {
          toast.show(`Consulta ${order.number} registrada`);
          setItem(null);
          onClose();
          onCreated?.(order);
        },
        onError: () => {
          setItem(null);
          setError("No se pudo registrar la consulta. Intenta de nuevo.");
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-3 pb-2">
      {customer ? (
        <div className="flex items-center gap-1 rounded-xl border border-neutral-200 py-1 pl-4 pr-1">
          <button
            type="button"
            onClick={() => setCustomerOpen(true)}
            className="min-h-11 min-w-0 flex-1 truncate text-left font-semibold"
          >
            {customer.name}
          </button>
          <IconButton label="Quitar cliente" onClick={() => setCustomer(null)}>
            <X size={20} aria-hidden />
          </IconButton>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setCustomerOpen(true)}
          className="flex min-h-12 items-center gap-3 rounded-xl border border-dashed border-pink-300 bg-pink-50 px-4 text-left font-medium text-pink-800 active:bg-pink-100"
        >
          <UserRound size={20} aria-hidden /> Cliente (opcional)
        </button>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-3 text-sm text-red-900"
        >
          {error}
        </p>
      )}

      <ProductPicker
        items={products.data}
        loading={products.isLoading}
        onlyInStock={false}
        placeholder="Buscar la prenda consultada"
        currency={settings.data?.currency}
        locale={settings.data?.locale}
        onSelect={setItem}
      />

      <VariantPicker
        item={item}
        usualSize={customer?.usualSize}
        lines={[]}
        includeOutOfStock
        title={item ? `Consulta: ${item.product.name}` : undefined}
        hint="Toca la talla por la que preguntaron."
        onPick={register}
        onClose={() => setItem(null)}
      />

      <CustomerPickerSheet
        open={customerOpen}
        customers={customers.data ?? []}
        loading={customers.isLoading}
        onClose={() => setCustomerOpen(false)}
        onSelect={(c) => {
          setCustomer(c);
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
        onSaved={(c) => setCustomer(c)}
        onOpenExisting={(c) => setCustomer(c)}
      />
    </div>
  );
}
