import { useMemo, useState } from "react";
import { Badge } from "../../../components/ui/Badge";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { Stepper } from "../../../components/ui/Stepper";
import { CATALOG_PRICE_NOTE } from "../../../domain/labels";
import { formatMoney } from "../../../domain/money";
import {
  CATALOG_LIMITS,
  CATALOG_PACKS,
  type CatalogPack,
  type CatalogRequestItem,
  type PublicProduct,
} from "../../../domain/schemas";
import { colorSwatch } from "../../catalog/logic";
import {
  describeUnits,
  firstAvailableColor,
  groupByColor,
  itemUnits,
  onlyAvailableSize,
  packChipLabel,
} from "../logic";

type Props = {
  /** Prenda elegida; `null` cierra la hoja. */
  product: PublicProduct | null;
  currency: string;
  locale: string;
  /** Devuelve `false` si no cabe en la solicitud (la hoja se queda abierta). */
  onAdd: (item: CatalogRequestItem) => boolean;
  onClose: () => void;
};

export function PublicProductSheet({
  product,
  currency,
  locale,
  onAdd,
  onClose,
}: Props) {
  return (
    <BottomSheet
      open={product !== null}
      onClose={onClose}
      title={product?.name ?? "Prenda"}
    >
      {product && (
        <ProductForm
          key={product.id}
          product={product}
          currency={currency}
          locale={locale}
          onAdd={onAdd}
        />
      )}
    </BottomSheet>
  );
}

function ProductForm({
  product,
  currency,
  locale,
  onAdd,
}: Omit<Props, "product" | "onClose"> & { product: PublicProduct }) {
  const groups = useMemo(() => groupByColor(product.variants), [product]);
  const [color, setColor] = useState(
    () => firstAvailableColor(groups) ?? groups[0]?.color ?? "",
  );
  const [size, setSize] = useState(() =>
    onlyAvailableSize(groups.find((g) => g.color === color)),
  );
  const [pack, setPack] = useState<CatalogPack>("unit");
  const [packCount, setPackCount] = useState(1);

  const group = groups.find((g) => g.color === color);
  const variant = group?.variants.find((v) => v.size === size);
  const units = itemUnits({ pack, packCount });
  const price = `${formatMoney(product.price, { currency, locale })} c/u`;

  const pickColor = (next: string) => {
    setColor(next);
    setSize(onlyAvailableSize(groups.find((g) => g.color === next)));
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-xl font-bold">{price}</p>
        <p className="text-sm text-neutral-600">{CATALOG_PRICE_NOTE}</p>
      </div>

      {groups.length > 1 ? (
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-2 text-sm font-semibold">Color</legend>
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => {
              const swatch = colorSwatch(g.color);
              return (
                <Chip
                  key={g.color}
                  selected={color === g.color}
                  disabled={!g.available}
                  struck={!g.available}
                  aria-label={g.available ? g.color : `${g.color}, agotado`}
                  onClick={() => pickColor(g.color)}
                  className="gap-2"
                >
                  {swatch && (
                    <span
                      aria-hidden
                      className="size-4 rounded-full border border-neutral-300"
                      style={{ backgroundColor: swatch }}
                    />
                  )}
                  {g.color}
                </Chip>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <p className="text-sm">
          <span className="font-semibold">Color:</span> {color}
        </p>
      )}

      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-2 text-sm font-semibold">Talla</legend>
        <div className="flex flex-wrap gap-2">
          {group?.variants.map((v) => (
            <Chip
              key={v.id}
              selected={size === v.size}
              disabled={!v.available}
              struck={!v.available}
              aria-label={
                v.available ? `Talla ${v.size}` : `Talla ${v.size}, agotada`
              }
              onClick={() => setSize(v.size)}
            >
              {v.size}
            </Chip>
          ))}
        </div>
        <p className="mt-2 flex items-center gap-2 text-sm text-neutral-600">
          {variant ? (
            <Badge tone={variant.available ? "success" : "danger"}>
              {variant.available ? "Disponible" : "Agotado"}
            </Badge>
          ) : (
            "Las tallas tachadas están agotadas."
          )}
        </p>
      </fieldset>

      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-2 text-sm font-semibold">Presentación</legend>
        <div className="flex flex-wrap gap-2">
          {CATALOG_PACKS.map((p) => (
            <Chip key={p} selected={pack === p} onClick={() => setPack(p)}>
              {packChipLabel(p)}
            </Chip>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Cuántas</p>
          <p className="text-sm text-neutral-600">= {describeUnits(units)}</p>
        </div>
        <Stepper
          value={packCount}
          onChange={setPackCount}
          min={1}
          max={CATALOG_LIMITS.maxPackCount}
          label="Cuántas presentaciones"
        />
      </div>

      <div className="sticky bottom-0 -mx-4 bg-white px-4 pb-1 pt-2">
        <Button
          fullWidth
          disabled={!variant?.available}
          onClick={() => {
            if (!variant?.available) return;
            onAdd({ variantId: variant.id, pack, packCount });
          }}
        >
          {variant?.available ? "Agregar a mi selección" : "Elige una talla"}
        </Button>
      </div>
    </div>
  );
}
