import { ImageOff } from "lucide-react";
import { Badge } from "../../../components/ui/Badge";
import { formatMoney } from "../../../domain/money";
import type { PublicProduct } from "../../../domain/schemas";
import { isProductAvailable } from "../logic";

type Props = {
  product: PublicProduct;
  currency: string;
  locale: string;
  onOpen: (product: PublicProduct) => void;
};

export function PublicProductCard({
  product,
  currency,
  locale,
  onOpen,
}: Props) {
  const available = isProductAvailable(product);
  const price = `${formatMoney(product.price, { currency, locale })} c/u`;
  return (
    <button
      type="button"
      disabled={!available}
      onClick={() => onOpen(product)}
      aria-label={`${product.name}, ${price}, ${available ? "disponible" : "agotado"}`}
      className="flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white text-left active:bg-neutral-50 disabled:active:bg-white"
    >
      <div className="relative aspect-square bg-neutral-100">
        {product.photoUrl ? (
          <img
            src={product.photoUrl}
            alt=""
            loading="lazy"
            className={`size-full object-cover ${available ? "" : "grayscale"}`}
          />
        ) : (
          <div className="flex size-full items-center justify-center text-neutral-400">
            <ImageOff size={32} aria-hidden />
          </div>
        )}
        <div className="absolute left-2 top-2">
          <Badge tone={available ? "success" : "danger"}>
            {available ? "Disponible" : "Agotado"}
          </Badge>
        </div>
      </div>
      <div className="flex flex-col gap-0.5 p-3">
        <span
          className={`line-clamp-2 text-sm font-semibold ${available ? "" : "text-neutral-500"}`}
        >
          {product.name}
        </span>
        <span className="text-base font-bold">{price}</span>
      </div>
    </button>
  );
}
