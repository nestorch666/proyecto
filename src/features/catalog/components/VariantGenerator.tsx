import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { Input } from "../../../components/ui/Input";
import { Stepper } from "../../../components/ui/Stepper";
import type { Variant } from "../../../domain/schemas";
import {
  COLOR_PRESETS,
  colorSwatch,
  generateVariants,
  SIZE_PRESETS,
} from "../logic";

type Props = {
  productId: string;
  variants: Variant[];
  onChange: (variants: Variant[]) => void;
  error?: string;
};

function ChipPicker({
  title,
  options,
  selected,
  onToggle,
  onAdd,
  addLabel,
}: {
  title: string;
  options: string[];
  selected: string[];
  onToggle: (value: string) => void;
  onAdd: (value: string) => void;
  addLabel: string;
}) {
  const [custom, setCustom] = useState("");
  const add = () => {
    const v = custom.trim();
    if (v) onAdd(v);
    setCustom("");
  };
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-1 text-sm font-medium text-neutral-700">
        {title}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Chip
            key={o}
            selected={selected.includes(o)}
            onClick={() => onToggle(o)}
          >
            {title === "Colores" && (
              <span
                aria-hidden
                className="mr-1.5 inline-block size-3 rounded-full border border-neutral-300"
                style={{ backgroundColor: colorSwatch(o) ?? "#e5e5e5" }}
              />
            )}
            {o}
          </Chip>
        ))}
      </div>
      <div className="flex gap-2">
        <div className="flex-1">
          <Input
            aria-label={addLabel}
            placeholder={addLabel}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
        </div>
        <Button
          variant="secondary"
          aria-label={`Agregar ${addLabel}`}
          onClick={add}
        >
          <Plus size={20} aria-hidden />
        </Button>
      </div>
    </fieldset>
  );
}

const unique = (a: string[]) => [...new Set(a)];

export function VariantGenerator({
  productId,
  variants,
  onChange,
  error,
}: Props) {
  // La selección es estado propio: con solo tallas elegidas aún no hay variantes.
  const [sizes, setSizes] = useState(() => unique(variants.map((v) => v.size)));
  const [colors, setColors] = useState(() =>
    unique(variants.map((v) => v.color)),
  );
  // Chips = presets + lo ya elegido (incluye valores propios).
  const [extraSizes, setExtraSizes] = useState<string[]>([]);
  const [extraColors, setExtraColors] = useState<string[]>([]);
  const [bulk, setBulk] = useState(1);

  const sizeOptions = unique([
    ...SIZE_PRESETS.Letra,
    ...SIZE_PRESETS.Número,
    ...extraSizes,
    ...sizes,
  ]);
  const colorOptions = unique([...COLOR_PRESETS, ...extraColors, ...colors]);

  const regenerate = (nextSizes: string[], nextColors: string[]) => {
    setSizes(nextSizes);
    setColors(nextColors);
    onChange(
      generateVariants({
        productId,
        sizes: nextSizes,
        colors: nextColors,
        initialStock: bulk,
        existing: variants,
      }),
    );
  };
  const toggle = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  const setStock = (id: string, stock: number) =>
    onChange(variants.map((v) => (v.id === id ? { ...v, stock } : v)));

  return (
    <div className="flex flex-col gap-4">
      <ChipPicker
        title="Tallas"
        options={sizeOptions}
        selected={sizes}
        onToggle={(v) => regenerate(toggle(sizes, v), colors)}
        onAdd={(v) => {
          setExtraSizes((p) => [...p, v]);
          regenerate(unique([...sizes, v]), colors);
        }}
        addLabel="Otra talla"
      />
      <ChipPicker
        title="Colores"
        options={colorOptions}
        selected={colors}
        onToggle={(v) => regenerate(sizes, toggle(colors, v))}
        onAdd={(v) => {
          setExtraColors((p) => [...p, v]);
          regenerate(sizes, unique([...colors, v]));
        }}
        addLabel="Otro color"
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      {variants.length > 0 && (
        <section aria-label="Variantes" className="flex flex-col gap-3">
          <h3 className="text-base font-semibold">
            {variants.length} variantes
          </h3>
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-neutral-50 p-3">
            <span className="text-sm font-medium">Stock para todas</span>
            <Stepper value={bulk} onChange={setBulk} label="Stock para todas" />
            <Button
              variant="secondary"
              onClick={() =>
                onChange(variants.map((v) => ({ ...v, stock: bulk })))
              }
            >
              Aplicar a todas
            </Button>
          </div>
          <ul className="flex flex-col divide-y divide-neutral-100">
            {variants.map((v) => (
              <li key={v.id} className="flex items-center justify-between py-1">
                <span className="text-sm">
                  {v.color} · talla {v.size}
                </span>
                <Stepper
                  value={v.stock}
                  onChange={(n) => setStock(v.id, n)}
                  label={`Stock ${v.color} ${v.size}`}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
