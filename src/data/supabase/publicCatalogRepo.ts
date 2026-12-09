import { CatalogRequestSchema } from "../../domain/schemas";
import { getSupabase } from "../../lib/supabase";
import type { PublicCatalogRepo } from "../repositories";
import {
  publicCatalogFromRpc,
  receiptFromRpc,
  translatePublicCatalogError,
} from "./publicCatalogMapper";
import type { Json } from "./types";

/**
 * Catálogo público: lo usa una persona SIN sesión, así que NO toca tablas (el rol `anon` no
 * puede leerlas): solo las dos funciones abiertas de `0009_public_catalog.sql`.
 */
export function createSupabasePublicCatalogRepo(): PublicCatalogRepo {
  return {
    async getCatalog(slug) {
      const { data, error } = await getSupabase().rpc("public_catalog", {
        p_slug: slug,
      });
      if (error) throw translatePublicCatalogError(error, slug);
      return publicCatalogFromRpc(data);
    },

    async submitRequest(slug, input) {
      // Mismas reglas que el mock (y la base las vuelve a aplicar).
      const request = CatalogRequestSchema.parse(input);
      const { data, error } = await getSupabase().rpc(
        "submit_catalog_request",
        {
          p_slug: slug,
          p_request: {
            name: request.name,
            phone: request.phone,
            items: request.items,
            website: request.website,
          } as Json,
        },
      );
      if (error) throw translatePublicCatalogError(error, slug);
      return receiptFromRpc(data);
    },
  };
}
