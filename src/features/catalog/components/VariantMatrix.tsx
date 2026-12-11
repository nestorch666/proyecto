import { useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { Stepper } from "../../../components/ui/Stepper";
import type { Variant } from "../../../domain/schemas";
import { buildVariantMatrix, colorSwatch } from "../logic";

type Props = {
  variants: Variant[];
  saving?: boolean;
  /** Sin esto la tabla es solo de lectura (11.4: quien no administra el catálogo). */
  onUpdateStock?: (variantId: string, stock: number) => Promise<unknown>;
};

function ColorDot({ color }: { color: string }) {
  const css = colorSwatch(color);
  return (
    <span
      aria-hidden
      className="inline-block size-3.5 shrink-0 rounded-full border border-neutral-300"
      style={
        css
          ? { backgroundColor: css }
          : {
              backgroundImage:
                "conic-gradient(#f472b6, #facc15, #4ade80, #60a5fa, #f472b6)",
            }
      }
    />
  );
}

export function VariantMatrix({ variants, saving, onUpdateStock }: Props) {
  const { sizes, colors, cell } = buildVariantMatrix(variants);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(0);
  const editing = variants.find((v) => v.id === editingId);

  const open = (v: Variant) => {
    setEditingId(v.id);
    setDraft(v.stock);
  };
  const save = async () => {
    if (!editing || !onUpdateStock) return;
    await onUpdateStock(editing.id, draft);
    setEditingId(null);
  };

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-center">
          <thead>
            <tr>
              <th scope="col" className="sr-only">
                Color
              </th>
              {sizes.map((s) => (
                <th key={s} scope="col" className="text-sm font-semibold">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {colors.map((color) => (
              <tr key={color}>
                <th
                  scope="row"
                  className="whitespace-nowrap pr-1 text-left text-sm font-medium"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ColorDot color={color} />
                    {color}
                  </span>
                </th>
                {sizes.map((size) => {
                  const v = cell(size, color);
                  if (!v)
                    return (
                      <td key={size} className="text-neutral-300">
                        –
                      </td>
                    );
                  const tone =
                    v.stock === 0
                      ? "bg-neutral-100 text-neutral-500 line-through"
                      : v.stock <= 2
                        ? "bg-amber-100 text-amber-900"
                        : "bg-green-50 text-green-900";
                  if (!onUpdateStock) {
                    return (
                      <td key={size}>
                        <span
                          className={`flex min-h-11 min-w-11 items-center justify-center rounded-lg text-base font-semibold ${tone}`}
                        >
                          <span aria-hidden>{v.stock}</span>
                          <span className="sr-only">
                            {color} talla {size}: {v.stock} en stock
                          </span>
                        </span>
                      </td>
                    );
                  }
                  return (
                    <td key={size}>
                      <button
                        type="button"
                        onClick={() => open(v)}
                        aria-label={`${color} talla ${size}: ${v.stock} en stock. Ajustar`}
                        className={`min-h-11 min-w-11 w-full rounded-lg text-base font-semibold active:bg-pink-100 ${tone}`}
                      >
                        {v.stock}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <BottomSheet
        open={Boolean(editing)}
        onClose={() => setEditingId(null)}
        title="Ajustar stock"
      >
        {editing && (
          <div className="flex flex-col items-center gap-4 pb-2">
            <p className="flex items-center gap-2 text-base">
              <ColorDot color={editing.color} />
              {editing.color} · talla {editing.size}
            </p>
            <Stepper value={draft} onChange={setDraft} label="Stock" />
            <Button fullWidth onClick={save} disabled={saving}>
              Guardar stock
            </Button>
          </div>
        )}
      </BottomSheet>
    </>
  );
}
