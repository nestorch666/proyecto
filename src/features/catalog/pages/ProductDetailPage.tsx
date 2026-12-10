import { ArrowLeft, Pencil, Share2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { EmptyState } from "../../../components/ui/EmptyState";
import { IconButton } from "../../../components/ui/IconButton";
import { Money } from "../../../components/ui/Money";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useToast } from "../../../components/ui/toastContext";
import { browserShareEnv, shareProduct } from "../../../lib/share";
import { buildProductShareMessage } from "../../../lib/whatsapp";
import { useCustomers } from "../../customers/hooks";
import { useMarkRestockNotified, useOrders } from "../../orders/hooks";
import { type WaitingPerson, waitingByVariant } from "../../orders/logic";
import { useQuoteStore } from "../../quote/store";
import { useSettings } from "../../settings/hooks";
import { RestockNoticeSheet } from "../components/RestockNoticeSheet";
import { VariantMatrix } from "../components/VariantMatrix";
import { useProduct, useProductPhotoFile, useUpdateStock } from "../hooks";
import { inStockColors, totalStock } from "../logic";

export function ProductDetailPage() {
  const { productId: id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, isLoading, isError } = useProduct(id);
  const { data: settings } = useSettings();
  const updateStock = useUpdateStock();
  const money = { currency: settings?.currency, locale: settings?.locale };
  const { data: orders } = useOrders();
  const { data: customers } = useCustomers();
  const markNotified = useMarkRestockNotified();
  const [noticeVariantId, setNoticeVariantId] = useState<string | null>(null);
  const quoteCustomer = useQuoteStore((s) => s.customer);
  const photo = useProductPhotoFile(
    data?.product.photoUrl,
    data?.product.name ?? "",
  );

  if (isLoading)
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="aspect-square w-full" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    );

  if (isError || !data)
    return (
      <EmptyState
        title="No encontramos esta prenda"
        action={
          <Link to="/catalogo">
            <Button>Volver al catálogo</Button>
          </Link>
        }
      />
    );

  const { product, variants } = data;
  const total = totalStock(variants);
  const waiting = waitingByVariant(orders ?? [], customers ?? []);
  const waitingVariants = variants.filter(
    (v) => (waiting.get(v.id)?.length ?? 0) > 0,
  );
  const noticeVariant = variants.find((v) => v.id === noticeVariantId);

  const notify = (person: WaitingPerson) => {
    if (!noticeVariant) return;
    markNotified.mutate(
      { orderIds: person.orderIds, variantId: noticeVariant.id },
      { onError: () => toast.show("No se pudo marcar como avisada") },
    );
  };

  const changeStock = async (variantId: string, stock: number) => {
    const before = variants.find((v) => v.id === variantId);
    await updateStock.mutateAsync(
      { variantId, stock },
      { onError: () => toast.show("No se pudo guardar el stock") },
    );
    if (
      before &&
      before.stock <= 0 &&
      stock > 0 &&
      (waiting.get(variantId)?.length ?? 0) > 0
    )
      setNoticeVariantId(variantId);
  };

  const share = async () => {
    const text = buildProductShareMessage({
      storeName: settings?.storeName ?? "nuestra tienda",
      customerName: quoteCustomer?.name,
      productName: product.name,
      price: product.price,
      currency: settings?.currency ?? "NIO",
      locale: settings?.locale ?? "es-NI",
      colors: inStockColors(variants),
    });
    const outcome = await shareProduct(
      {
        text,
        file: photo.data ?? null,
        hasPhoto: Boolean(product.photoUrl),
      },
      browserShareEnv(),
    );
    if (outcome.kind === "text" && outcome.reason !== "none") {
      toast.show("No se pudo adjuntar la foto: se compartió solo el texto");
    }
  };

  return (
    <article className="flex flex-col gap-4 pb-20">
      <div className="flex items-center gap-1">
        <IconButton label="Volver" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} aria-hidden />
        </IconButton>
        <h1 className="flex-1 truncate text-xl font-bold">{product.name}</h1>
        <IconButton label="Compartir prenda" onClick={share}>
          <Share2 size={20} aria-hidden />
        </IconButton>
        <IconButton
          label="Editar prenda"
          onClick={() => navigate(`/catalogo/${product.id}/editar`)}
        >
          <Pencil size={20} aria-hidden />
        </IconButton>
        <Badge
          tone={total === 0 ? "danger" : total <= 5 ? "warning" : "success"}
        >
          {total === 0 ? "Agotado" : `${total} en stock`}
        </Badge>
      </div>

      {product.photoUrl ? (
        <img
          src={product.photoUrl}
          alt={product.name}
          className="aspect-square w-full rounded-2xl bg-neutral-100 object-cover"
        />
      ) : (
        <div className="aspect-square w-full rounded-2xl bg-neutral-100" />
      )}

      <div className="flex gap-6">
        <div>
          <p className="text-xs text-neutral-600">Minorista</p>
          <Money
            cents={product.price}
            {...money}
            className="text-xl font-bold"
          />
        </div>
        {product.wholesalePrice !== undefined && (
          <div>
            <p className="text-xs text-neutral-600">Mayorista</p>
            <Money
              cents={product.wholesalePrice}
              {...money}
              className="text-xl font-bold"
            />
          </div>
        )}
      </div>

      <section aria-labelledby="stock-title" className="flex flex-col gap-2">
        <h2 id="stock-title" className="text-base font-semibold">
          Stock por talla y color
        </h2>
        <p className="text-sm text-neutral-600">
          Toca una celda para ajustarlo.
        </p>
        <VariantMatrix
          variants={variants}
          saving={updateStock.isPending}
          onUpdateStock={changeStock}
        />
      </section>

      {waitingVariants.length > 0 && (
        <section
          aria-labelledby="waiting-title"
          className="flex flex-col gap-2"
        >
          <h2 id="waiting-title" className="text-base font-semibold">
            Esperando reposición
          </h2>
          <ul className="flex flex-col gap-2">
            {waitingVariants.map((v) => {
              const n = waiting.get(v.id)?.length ?? 0;
              return (
                <li
                  key={v.id}
                  className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-neutral-200 px-3 py-2"
                >
                  <span className="text-sm">
                    {v.size} {v.color} ·{" "}
                    <strong>{n === 1 ? "1 persona" : `${n} personas`}</strong>
                  </span>
                  {v.stock > 0 && (
                    <Button
                      variant="secondary"
                      onClick={() => setNoticeVariantId(v.id)}
                    >
                      Avisar
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {noticeVariant && (
        <RestockNoticeSheet
          open
          onClose={() => setNoticeVariantId(null)}
          storeName={settings?.storeName ?? "nuestra tienda"}
          productName={product.name}
          size={noticeVariant.size}
          color={noticeVariant.color}
          people={waiting.get(noticeVariant.id) ?? []}
          busy={markNotified.isPending}
          onNotified={notify}
        />
      )}

      <div className="fixed inset-x-0 bottom-16 z-10 mx-auto max-w-md px-4 pb-[env(safe-area-inset-bottom)]">
        <Button
          fullWidth
          onClick={() => navigate(`/cotizar?producto=${product.id}`)}
        >
          Cotizar esta prenda
        </Button>
      </div>
    </article>
  );
}
