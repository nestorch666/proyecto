import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepositories, type ProductWithVariants } from "../../data";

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
