import { useEffect, useRef } from "react";
import { Money } from "../../../components/ui/Money";
import { ORDER_STATUS_LABELS } from "../../../domain/labels";
import { FUNNEL_STATUSES, type Funnel, type FunnelStatus } from "../logic";

type Props = {
  funnel: Funnel;
  active: FunnelStatus;
  onChange: (status: FunnelStatus) => void;
  /** Mientras carga se muestran guiones, no ceros que engañan. */
  loading?: boolean;
  currency?: string;
  locale?: string;
};

/**
 * Pestañas del embudo con conteo y monto. Scroll horizontal con snap: en 390 px caben
 * ~3 y la activa se centra sola (también al llegar con `?estado=` de otra pestaña).
 */
export function StatusTabs({
  funnel,
  active,
  onChange,
  loading = false,
  currency,
  locale,
}: Props) {
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // `active` cambia qué pestaña se centra.
    void active;
    activeRef.current?.scrollIntoView?.({
      inline: "center",
      block: "nearest",
      behavior: "smooth",
    });
  }, [active]);

  return (
    <div
      role="tablist"
      aria-label="Estado del pedido"
      className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-1"
    >
      {FUNNEL_STATUSES.map((status) => {
        const selected = status === active;
        const { count, total } = funnel[status];
        return (
          <button
            key={status}
            ref={selected ? activeRef : undefined}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(status)}
            className={`flex min-h-16 min-w-[7.5rem] shrink-0 snap-center flex-col items-start justify-center rounded-xl border px-3 py-2 text-left ${
              selected
                ? "border-pink-600 bg-pink-600 text-white"
                : "border-neutral-300 bg-white text-neutral-900 active:bg-neutral-50"
            }`}
          >
            <span className="text-sm font-semibold">
              {ORDER_STATUS_LABELS[status]}{" "}
              <span
                className={`rounded-full px-1.5 text-xs ${
                  selected ? "bg-white/25" : "bg-neutral-100"
                }`}
              >
                {loading ? "–" : count}
              </span>
            </span>
            {loading ? (
              <span className="text-xs text-neutral-500">Cargando…</span>
            ) : (
              <Money
                cents={total}
                currency={currency}
                locale={locale}
                className={`text-xs ${selected ? "text-white/90" : "text-neutral-600"}`}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
