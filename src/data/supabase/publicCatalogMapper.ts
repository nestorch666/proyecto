import {
  type CatalogReceipt,
  CatalogReceiptSchema,
  type PublicCatalog,
  PublicCatalogSchema,
} from "../../domain/schemas";
import {
  InvalidPhoneError,
  NotFoundError,
  RateLimitError,
} from "../repositories";
import type { RpcError } from "./orderErrors";

/** Respuesta de `public_catalog` (0009): ya viene con la forma del dominio; se valida igual. */
export function publicCatalogFromRpc(data: unknown): PublicCatalog {
  return PublicCatalogSchema.parse(data);
}

/** Respuesta de `submit_catalog_request` (0009). */
export function receiptFromRpc(data: unknown): CatalogReceipt {
  return CatalogReceiptSchema.parse(data);
}

/**
 * Traduce los errores de las funciones públicas de `0009_public_catalog.sql`
 * (message = código; details = texto) a los errores de dominio que entiende la pantalla.
 */
export function translatePublicCatalogError(
  error: RpcError,
  slug: string,
): Error {
  const details = error.details ?? undefined;
  switch (error.message) {
    case "not_found":
      return new NotFoundError(
        details === "variant" ? "Producto" : "Catálogo",
        slug,
      );
    case "rate_limited":
      return new RateLimitError(details === "store" ? "store" : "phone");
    case "invalid_input":
      // Solo el teléfono tiene error propio en el contrato; el resto ya lo valida el formulario.
      return details?.startsWith("Revisa tu número")
        ? new InvalidPhoneError()
        : new Error(details ?? "Solicitud inválida");
  }
  return Object.assign(new Error(error.message ?? "Error desconocido"), error);
}
