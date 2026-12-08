import { z } from "zod";
import { OrderStatusSchema } from "../../domain/schemas";
import {
  InvalidPaymentError,
  NotFoundError,
  OrderTransitionError,
} from "../repositories";

/**
 * Traduce los errores de las RPC de `0003_rpc.sql` (message = código, details = JSON o
 * texto) a los errores de dominio que ya entiende la UI. Lo desconocido se devuelve igual.
 */
export type RpcError = { message?: string; details?: string | null };

const ENTITY_LABEL: Record<string, string> = {
  order: "Pedido",
  customer: "Cliente",
  variant: "Variante",
};

const ShortagesSchema = z.object({
  shortages: z.array(
    z.object({
      variantId: z.string(),
      requested: z.number(),
      available: z.number(),
    }),
  ),
});
const TransitionSchema = z.object({
  from: OrderStatusSchema,
  to: OrderStatusSchema,
});

function parseDetails(details: string | null | undefined): unknown {
  if (!details) return undefined;
  try {
    return JSON.parse(details);
  } catch {
    return undefined;
  }
}

/** `id` = el pedido (u otro recurso) sobre el que se operaba, para `NotFoundError`. */
export function translateRpcError(error: RpcError, id = ""): Error {
  const details = error.details ?? undefined;
  switch (error.message) {
    case "insufficient_stock": {
      const parsed = ShortagesSchema.safeParse(parseDetails(details));
      if (parsed.success) {
        return new OrderTransitionError({
          code: "insufficient_stock",
          shortages: parsed.data.shortages,
        });
      }
      break;
    }
    case "invalid_transition": {
      const parsed = TransitionSchema.safeParse(parseDetails(details));
      if (parsed.success) {
        return new OrderTransitionError({
          code: "invalid_transition",
          from: parsed.data.from,
          to: parsed.data.to,
        });
      }
      break;
    }
    case "invalid_payment":
      return new InvalidPaymentError(details || "Abono inválido");
    case "not_found":
      return new NotFoundError(ENTITY_LABEL[details ?? ""] ?? "Registro", id);
  }
  return Object.assign(new Error(error.message ?? "Error desconocido"), error);
}
