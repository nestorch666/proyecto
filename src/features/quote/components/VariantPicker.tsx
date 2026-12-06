import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Chip } from "../../../components/ui/Chip";
import type { ProductWithVariants } from "../../../data";
import { colorSwatch } from "../../catalog/logic";
import { availableVariantsByColor, type DraftLine, qtyInDraft } from "../logic";

type Props = {
  /** Prenda elegida; `null` cierra el sheet. */
  item: ProductWithVariants | null;
  /** Talla habitual del cliente: se resalta, no se preselecciona. */
  usualSize?: string;
  lines: readonly DraftLine[];
  /** Consultas: muestra también las tallas agotadas (tachadas pero tocables). */
  includeOutOfStock?: boolean;
  title?: string;
  hint?: string;
  onPick: (item: ProductWithVariants, variantId: string) => void;
  onClose: () => void;
};

/**
 * Un toque en una talla de un color agrega la variante (talla + color a la vez).
 * Solo se ofrecen variantes con stock; lo ya agregado se descuenta de lo disponible.
 */
export function VariantPicker({
  item,
  usualSize,
  lines,
  includeOutOfStock = false,
  title,
  hint,
  onPick,
  onClose,
}: Props) {
  const groups = item
    ? availableVariantsByColor(item.variants, includeOutOfStock)
    : [];

  return (
    <BottomSheet
      open={item !== null}
      onClose={onClose}
      title={title ?? item?.product.name ?? "Elegir talla"}
    >
      {item && (
        <div className="flex flex-col gap-4 pb-2">
          <p className="text-sm text-neutral-600">
            {hint ?? "Toca la talla del color que quieres agregar."}
            {usualSize && ` Talla habitual del cliente: ${usualSize}.`}
          </p>
          {groups.length === 0 && (
            <p className="rounded-xl bg-neutral-100 p-3 text-sm">
              {includeOutOfStock
                ? "Esta prenda no tiene variantes."
                : "Esta prenda está agotada."}
            </p>
          )}
          {groups.map(({ color, variants }) => {
            const swatch = colorSwatch(color);
            return (
              <fieldset key={color} className="m-0 border-0 p-0">
                <legend className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  {swatch && (
                    <span
                      aria-hidden
                      className="size-4 rounded-full border border-neutral-300"
                      style={{ backgroundColor: swatch }}
                    />
                  )}
                  {color}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {variants.map((v) => {
                    const inDraft = qtyInDraft(lines, v.id);
                    const left = v.stock - inDraft;
                    const highlight = usualSize === v.size;
                    return (
                      <Chip
                        key={v.id}
                        disabled={left < 1 && !includeOutOfStock}
                        struck={left < 1}
                        aria-label={
                          left < 1
                            ? `${color} talla ${v.size}, agotada`
                            : `${color} talla ${v.size}, quedan ${left}`
                        }
                        onClick={() => onPick(item, v.id)}
                        className={
                          highlight
                            ? "flex-col gap-0 border-2 border-pink-600 py-1"
                            : "flex-col gap-0 py-1"
                        }
                      >
                        <span className="text-base font-semibold">
                          {v.size}
                        </span>
                        <span className="text-[11px] font-normal opacity-80">
                          {left < 1 ? "agotada" : `${left} disp.`}
                        </span>
                      </Chip>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        </div>
      )}
    </BottomSheet>
  );
}
