import { ArrowLeft, Camera, Image as ImageIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Button } from "../../../components/ui/Button";
import { IconButton } from "../../../components/ui/IconButton";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useToast } from "../../../components/ui/toastContext";
import type { ProductWithVariants } from "../../../data";
import type { Variant } from "../../../domain/schemas";
import { VariantGenerator } from "../components/VariantGenerator";
import { useProduct, useProducts, useSaveProduct } from "../hooks";
import {
  type ProductFormErrors,
  type ProductFormValues,
  validateProductForm,
} from "../logic";

const centsToText = (c?: number) => (c === undefined ? "" : String(c / 100));

export function ProductFormPage() {
  const { productId } = useParams();
  const { data, isLoading } = useProduct(productId);
  if (productId && isLoading) return <Skeleton className="h-64 w-full" />;
  // key: reinicia el estado cuando llegan los datos del producto a editar.
  return <ProductForm key={data?.product.id ?? "new"} initial={data} />;
}

function ProductForm({ initial }: { initial?: ProductWithVariants }) {
  const navigate = useNavigate();
  const toast = useToast();
  const save = useSaveProduct();
  const { data: all } = useProducts();
  const productId = useMemo(
    () => initial?.product.id ?? crypto.randomUUID(),
    [initial],
  );
  const [values, setValues] = useState<ProductFormValues>({
    name: initial?.product.name ?? "",
    category: initial?.product.category ?? "",
    price: centsToText(initial?.product.price),
    wholesalePrice: centsToText(initial?.product.wholesalePrice),
  });
  const [variants, setVariants] = useState<Variant[]>(initial?.variants ?? []);
  const [photoUrl, setPhotoUrl] = useState(initial?.product.photoUrl);
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const objectUrl = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );

  const categories = useMemo(
    () => [...new Set((all ?? []).map((i) => i.product.category))].sort(),
    [all],
  );
  const set =
    (k: keyof ProductFormValues) => (e: { target: { value: string } }) =>
      setValues((p) => ({ ...p, [k]: e.target.value }));

  const onPhoto = (file?: File) => {
    if (!file) return;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = URL.createObjectURL(file);
    setPhotoUrl(objectUrl.current);
  };

  const submit = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const r = validateProductForm(values, variants);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    try {
      const saved = await save.mutateAsync({
        product: {
          ...r.product,
          id: productId,
          photoUrl,
          active: initial?.product.active ?? true,
          createdAt: initial?.product.createdAt ?? new Date().toISOString(),
        },
        variants,
      });
      toast.show(initial ? "Prenda actualizada" : "Prenda creada");
      navigate(`/catalogo/${saved.product.id}`, { replace: true });
    } catch {
      toast.show("No se pudo guardar la prenda");
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 pb-24">
      <div className="flex items-center gap-1">
        <IconButton label="Volver" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} aria-hidden />
        </IconButton>
        <h1 className="text-xl font-bold">
          {initial ? "Editar prenda" : "Nueva prenda"}
        </h1>
      </div>

      <div className="flex flex-col gap-2">
        {photoUrl ? (
          <img
            src={photoUrl}
            alt="Foto de la prenda"
            className="aspect-square w-full rounded-2xl bg-neutral-100 object-cover"
          />
        ) : (
          <div className="flex aspect-video w-full items-center justify-center rounded-2xl bg-neutral-100 text-sm text-neutral-600">
            Sin foto
          </div>
        )}
        {/* Dos entradas: galería (sin capture) y cámara trasera (capture). */}
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="Elegir foto de la galería"
          onChange={(e) => onPhoto(e.target.files?.[0])}
        />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          aria-label="Tomar foto con la cámara"
          onChange={(e) => onPhoto(e.target.files?.[0])}
        />
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            onClick={() => galleryRef.current?.click()}
          >
            <ImageIcon size={20} aria-hidden /> Galería
          </Button>
          <Button
            variant="secondary"
            onClick={() => cameraRef.current?.click()}
          >
            <Camera size={20} aria-hidden /> Cámara
          </Button>
        </div>
      </div>

      <Input
        label="Nombre"
        value={values.name}
        onChange={set("name")}
        error={errors.name}
        autoComplete="off"
      />
      <Input
        label="Categoría"
        list="categorias"
        value={values.category}
        onChange={set("category")}
        error={errors.category}
        autoComplete="off"
      />
      <datalist id="categorias">
        {categories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Precio minorista"
          inputMode="decimal"
          value={values.price}
          onChange={set("price")}
          error={errors.price}
        />
        <Input
          label="Precio mayorista"
          inputMode="decimal"
          placeholder="Opcional"
          value={values.wholesalePrice}
          onChange={set("wholesalePrice")}
          error={errors.wholesalePrice}
        />
      </div>

      <VariantGenerator
        productId={productId}
        variants={variants}
        onChange={setVariants}
        error={errors.variants}
      />

      <div className="fixed inset-x-0 bottom-16 z-10 mx-auto max-w-md px-4 pb-[env(safe-area-inset-bottom)]">
        <Button type="submit" fullWidth disabled={save.isPending}>
          {initial ? "Guardar cambios" : "Crear prenda"}
        </Button>
      </div>
    </form>
  );
}
