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
import { useOrders } from "../../orders/hooks";
import { type WaitingPerson, waitingByVariant } from "../../orders/logic";
import { useQuoteStore } from "../../quote/store";
import { useSettings } from "../../settings/hooks";
import { usePermissions } from "../../staff/hooks";
import { RestockNoticeSheet } from "../components/RestockNoticeSheet";
import { VariantMatrix } from "../components/VariantMatrix";
import {
  useProduct,
  useProductPhotoFile,
  useSaveProduct,
  useUpdateStock,
} from "../hooks";
import { inStockColors, totalStock } from "../logic";

export function ProductDetailPage() {
  const { productId: id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, isLoading, isError } = useProduct(id);
  const { data: settings } = useSettings();
  const updateStock = useUpdateStock();
  const saveProduct = useSaveProduct();
  // 11.4: editar, ajustar stock y publicar/ocultar → owner y catalog_manager.
  const canManage = usePermissions().can("catalog.manage");
  const money = { currency: settings?.currency, locale: settings?.locale };
  const { data: orders } = useOrders();
  const { data: customers } = useCustomers();
  // Aviso al reponer (10.2a): solo vive en pantalla, no se guarda.
  const [notice, setNotice] = useState<{
    variantId: string;
    people: WaitingPerson[];
  } | null>(null);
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
  const waitingFor = (stockOf: (variantId: string, stock: number) => number) =>
    waitingByVariant(
      orders ?? [],
      customers ?? [],
      new Map(variants.map((v) => [v.id, stockOf(v.id, v.stock)])),
    );
  const waiting = waitingFor((_, stock) => stock);
  const waitingVariants = variants.filter(
    (v) => (waiting.get(v.id)?.length ?? 0) > 0,
  );
  const noticeVariant = variants.find((v) => v.id === notice?.variantId);

  const changeStock = async (variantId: string, stock: number) => {
    const before = variants.find((v) => v.id === variantId);
    const waitingBefore = waiting.get(variantId) ?? [];
    await updateStock.mutateAsync(
      { variantId, stock },
      { onError: () => toast.show("No se pudo guardar el stock") },
    );
    if (!before || stock <= before.stock) return;
    // Quienes esperaban y ahora sí les alcanza.
    const stillWaiting = new Set(
      waitingFor((id, current) => (id === variantId ? stock : current))
        .get(variantId)
        ?.map((p) => p.key),
    );
    const people = waitingBefore.filter((p) => !stillWaiting.has(p.key));
    if (people.length > 0) setNotice({ variantId, people });
  };

  const togglePublished = () =>
    saveProduct.mutate(
      { product: { ...product, active: !product.active }, variants },
      {
        onSuccess: () =>
          toast.show(
            product.active
              ? "Prenda oculta del catálogo"
              : "Prenda publicada en el catálogo",
          ),
        onError: () => toast.show("No se pudo guardar el cambio"),
      },
    );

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
        {canManage && (
          <IconButton
            label="Editar prenda"
            onClick={() => navigate(`/catalogo/${product.id}/editar`)}
          >
            <Pencil size={20} aria-hidden />
          </IconButton>
        )}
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

      {canManage ? (
        <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-neutral-200 px-3 text-sm font-medium">
          <span>
            Publicada en el catálogo
            <span className="block text-xs font-normal text-neutral-600">
              {product.active
                ? "Se ve en la lista y en el catálogo público."
                : "Oculta: no se ofrece a clientes."}
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-checked={product.active}
            checked={product.active}
            disabled={saveProduct.isPending}
            onChange={togglePublished}
            className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-neutral-300 transition-colors before:absolute before:left-0.5 before:top-0.5 before:size-6 before:rounded-full before:bg-white before:transition-transform checked:bg-pink-600 checked:before:translate-x-5 disabled:opacity-50"
          />
        </label>
      ) : (
        !product.active && (
          <p className="rounded-xl bg-neutral-100 p-3 text-sm text-neutral-700">
            Esta prenda está oculta del catálogo.
          </p>
        )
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
        {canManage && (
          <p className="text-sm text-neutral-600">
            Toca una celda para ajustarlo.
          </p>
        )}
        <VariantMatrix
          variants={variants}
          saving={updateStock.isPending}
          onUpdateStock={canManage ? changeStock : undefined}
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
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {noticeVariant && (
        <RestockNoticeSheet
          open
          onClose={() => setNotice(null)}
          storeName={settings?.storeName ?? "nuestra tienda"}
          productName={product.name}
          size={noticeVariant.size}
          color={noticeVariant.color}
          people={notice?.people ?? []}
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
