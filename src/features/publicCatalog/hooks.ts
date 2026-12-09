import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepositories, NotFoundError } from "../../data";
import type { CatalogRequest } from "../../domain/schemas";
import { orderKeys } from "../orders/hooks";

export const publicCatalogKeys = {
  catalog: (slug: string) => ["publicCatalog", slug] as const,
};

/** Catálogo público de una tienda; un link inexistente o apagado no se reintenta. */
export function usePublicCatalog(slug: string) {
  return useQuery({
    queryKey: publicCatalogKeys.catalog(slug),
    queryFn: () => getRepositories().publicCatalog.getCatalog(slug),
    retry: (count, error) => !(error instanceof NotFoundError) && count < 1,
  });
}

/** Envía la solicitud. En la demo (mismo navegador) refresca los pedidos del CRM. */
export function useSubmitCatalogRequest(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (request: CatalogRequest) =>
      getRepositories().publicCatalog.submitRequest(slug, request),
    onSuccess: () => qc.invalidateQueries({ queryKey: orderKeys.all }),
  });
}
