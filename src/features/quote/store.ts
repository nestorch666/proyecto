import { create } from "zustand";
import type { DiscountInput } from "../../domain/pricing";
import type { Customer, OrderChannel } from "../../domain/schemas";
import {
  addLine,
  type DraftProduct,
  type DraftVariant,
  EMPTY_DRAFT,
  type QuoteDraft,
  setLineQty,
} from "./logic";

type QuoteActions = {
  setCustomer: (customer: Customer | null) => void;
  /** Devuelve `false` si no hay stock suficiente (no cambia nada). */
  addItem: (
    product: DraftProduct,
    variant: DraftVariant,
    qty?: number,
  ) => boolean;
  setQty: (variantId: string, qty: number) => void;
  removeItem: (variantId: string) => void;
  setDeliveryFee: (cents: number) => void;
  setDiscount: (discount: DiscountInput | undefined) => void;
  setChannel: (channel: OrderChannel) => void;
  /** Borrador nuevo con un cliente preseleccionado (ficha de cliente, 3.3). */
  startWithCustomer: (customer: Customer, defaultDeliveryFee?: number) => void;
  /** Borrador nuevo con una prenda precargada (detalle de producto, 2.2). */
  startWithItem: (
    product: DraftProduct,
    variant: DraftVariant,
    defaultDeliveryFee?: number,
  ) => boolean;
  /** Reemplaza todo el borrador (ej. al cotizar una consulta existente). */
  startWithDraft: (draft: QuoteDraft) => void;
  reset: () => void;
};

export const useQuoteStore = create<QuoteDraft & QuoteActions>()(
  (set, get) => ({
    ...EMPTY_DRAFT,
    setCustomer: (customer) => set({ customer }),
    addItem: (product, variant, qty = 1) => {
      const res = addLine(get().lines, product, variant, qty);
      if (res.ok) set({ lines: res.lines });
      return res.ok;
    },
    setQty: (variantId, qty) =>
      set({ lines: setLineQty(get().lines, variantId, qty) }),
    removeItem: (variantId) =>
      set({ lines: setLineQty(get().lines, variantId, 0) }),
    setDeliveryFee: (deliveryFee) => set({ deliveryFee }),
    setDiscount: (discount) => set({ discount }),
    setChannel: (channel) => set({ channel }),
    startWithCustomer: (customer, defaultDeliveryFee = 0) =>
      set({ ...EMPTY_DRAFT, customer, deliveryFee: defaultDeliveryFee }),
    startWithItem: (product, variant, defaultDeliveryFee = 0) => {
      const res = addLine([], product, variant, 1);
      set({
        ...EMPTY_DRAFT,
        deliveryFee: defaultDeliveryFee,
        lines: res.lines,
      });
      return res.ok;
    },
    startWithDraft: (draft) => set({ ...EMPTY_DRAFT, ...draft }),
    reset: () => set({ ...EMPTY_DRAFT }),
  }),
);
