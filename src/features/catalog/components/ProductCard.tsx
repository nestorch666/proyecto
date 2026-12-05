import { ImageOff } from "lucide-react";
import { Link } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { Money } from "../../../components/ui/Money";
import type { ProductWithVariants } from "../../../data";
import { summarizeProduct } from "../logic";

type Props = {
  item: ProductWithVariants;
  currency?: string;
  locale?: string;
};

function StockBadge({ total, level }: { total: number; level: string }) {
  if (level === "out") return <Badge tone="danger">Agotado</Badge>;
  if (level === "last") {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-bold text-white">
        Última unidad
      </span>
    );
  }
  if (level === "low") return <Badge tone="warning">Quedan {total}</Badge>;
  return <Badge tone="success">{total} en stock</Badge>;
}

export function ProductCard({ item, currency, locale }: Props) {
  const { product } = item;
  const { totalStock, level, colors } = summarizeProduct(item);
  const out = level === "out";
  const shownColors = colors.slice(0, 3);
  const extra = colors.length - shownColors.length;

  return (
    <Link
      to={`/catalogo/${product.id}`}
      className="flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white active:bg-neutral-50"
    >
      <div className="relative aspect-square bg-neutral-100">
        {product.photoUrl ? (
          <img
            src={product.photoUrl}
            alt=""
            loading="lazy"
            className={`size-full object-cover ${out ? "grayscale" : ""}`}
          />
        ) : (
          <div className="flex size-full items-center justify-center text-neutral-400">
            <ImageOff size={32} aria-hidden />
          </div>
        )}
        <div className="absolute left-2 top-2">
          <StockBadge total={totalStock} level={level} />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="text-xs text-neutral-600">{product.category}</p>
        <h2 className="line-clamp-2 text-sm font-semibold leading-tight">
          {product.name}
        </h2>
        <div className="mt-auto pt-1">
          <Money
            cents={product.price}
            currency={currency}
            locale={locale}
            className="text-base font-bold text-neutral-900"
          />
          {product.wholesalePrice !== undefined && (
            <p className="text-xs text-neutral-700">
              Mayor:{" "}
              <Money
                cents={product.wholesalePrice}
                currency={currency}
                locale={locale}
                className="font-semibold"
              />
            </p>
          )}
        </div>
        <p className="min-h-4 text-xs text-neutral-600">
          {out
            ? "Sin colores disponibles"
            : `${shownColors.join(", ")}${extra > 0 ? ` +${extra}` : ""}`}
        </p>
      </div>
    </Link>
  );
}
