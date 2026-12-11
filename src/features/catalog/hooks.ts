import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepositories, type ProductWithVariants } from "../../data";
import { browserShareEnv, loadPhotoFile } from "../../lib/share";

export const productKeys = {
  all: ["products"] as const,
  list: () => ["products", "list"] as const,
  detail: (id: string) => ["products", "detail", id] as const,
};

export function useProducts() {
  return useQuery({
    queryKey: productKeys.list(),
    queryFn: () => getRepositories().products.list(),
  });
}

export function useProduct(id: string | undefined) {
  return useQuery({
    queryKey: productKeys.detail(id ?? ""),
    queryFn: () => getRepositories().products.get(id as string),
    enabled: Boolean(id),
  });
}

/**
 * Foto de la prenda como archivo, descargada de antemano para compartirla sin demora
 * (algunos navegadores exigen compartir justo después del toque). `null` si no carga.
 */
export function useProductPhotoFile(
  url: string | undefined,
  productName: string,
) {
  return useQuery({
    queryKey: ["product-photo-file", url ?? ""],
    queryFn: () =>
      loadPhotoFile(url as string, productName, browserShareEnv().fetch),
    enabled: Boolean(url),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
}

export function useUpdateStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ variantId, stock }: { variantId: string; stock: number }) =>
      getRepositories().products.updateStock(variantId, stock),
    onSuccess: () => qc.invalidateQueries({ queryKey: productKeys.all }),
  });
}

export function useSaveProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ProductWithVariants) =>
      getRepositories().products.save(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: productKeys.all });
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

/** 11.4: renombrar (o juntar) una categoría en todas sus prendas. */
export function useRenameCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ from, to }: { from: string; to: string }) =>
      getRepositories().products.renameCategory(from, to),
    onSuccess: () => qc.invalidateQueries({ queryKey: productKeys.all }),
  });
}
