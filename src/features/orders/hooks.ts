import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type CreateOrderInput,
  getRepositories,
  type PaymentInput,
} from "../../data";
import type { OrderStatus } from "../../domain/schemas";
import { productKeys } from "../catalog/hooks";
import { newCatalogRequests } from "./logic";

export const orderKeys = {
  all: ["orders"] as const,
  list: (status?: OrderStatus) => ["orders", status ?? "all"] as const,
  detail: (id: string) => ["orders", "detail", id] as const,
  payments: (id: string) => ["payments", id] as const,
};

export function useOrders(status?: OrderStatus) {
  return useQuery({
    queryKey: orderKeys.list(status),
    queryFn: () => getRepositories().orders.list(status),
  });
}

/**
 * Solicitudes nuevas del catálogo (más recientes primero). Comparte la consulta de
 * "Preguntó" y se refresca cada minuto para que lleguen sin recargar la app.
 */
export function useNewCatalogRequests() {
  return useQuery({
    queryKey: orderKeys.list("inquiry"),
    queryFn: () => getRepositories().orders.list("inquiry"),
    refetchInterval: 60_000,
    select: newCatalogRequests,
  });
}

export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: orderKeys.detail(id ?? ""),
    queryFn: () => getRepositories().orders.get(id as string),
    enabled: Boolean(id),
  });
}

export function useOrderPayments(orderId: string | undefined) {
  return useQuery({
    queryKey: orderKeys.payments(orderId ?? ""),
    queryFn: () => getRepositories().orders.listPayments(orderId as string),
    enabled: Boolean(orderId),
  });
}

/**
 * Crea el pedido. Con `status` "reserved" o "delivered" mueve el stock en la misma
 * operación (lanza `OrderTransitionError` o `InvalidPaymentError` sin crear nada).
 * Invalida pedidos, catálogo (stock) y métricas; la ficha del cliente se deriva de pedidos.
 */
export function useCreateOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateOrderInput) =>
      getRepositories().orders.create(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orderKeys.all });
      qc.invalidateQueries({ queryKey: productKeys.all });
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

/**
 * Actualiza una consulta o cotización (mismo pedido y número) y, según el estado
 * nuevo, mueve stock. Lanza `OrderTransitionError` / `InvalidPaymentError`.
 */
export function useUpdateOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      orderId,
      input,
    }: {
      orderId: string;
      input: CreateOrderInput;
    }) => getRepositories().orders.update(orderId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orderKeys.all });
      qc.invalidateQueries({ queryKey: productKeys.all });
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

/** Marca una solicitud del catálogo como vista. */
export function useMarkOrderSeen() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (orderId: string) => getRepositories().orders.markSeen(orderId),
    onSuccess: () => qc.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

/** Vincula un cliente a un pedido sin tocar sus prendas. */
export function useSetOrderCustomer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      orderId,
      customerId,
    }: {
      orderId: string;
      customerId: string;
    }) => getRepositories().orders.setCustomer(orderId, customerId),
    onSuccess: () => qc.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

/** Mueve stock (apartar/entregar/cancelar): lanza `OrderTransitionError`. */
export function useTransitionOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, to }: { orderId: string; to: OrderStatus }) =>
      getRepositories().orders.transition(orderId, to),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: orderKeys.all });
      qc.invalidateQueries({ queryKey: productKeys.all });
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

export type ReleaseResult = { released: string[]; failed: string[] };

/**
 * Cancela apartados uno por uno (cada uno devuelve su stock). Si uno falla, sigue con los
 * demás y lo reporta (10.4).
 */
export function useReleaseReservations() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (orderIds: readonly string[]): Promise<ReleaseResult> => {
      const result: ReleaseResult = { released: [], failed: [] };
      for (const orderId of orderIds) {
        try {
          await getRepositories().orders.transition(orderId, "cancelled");
          result.released.push(orderId);
        } catch {
          result.failed.push(orderId);
        }
      }
      return result;
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: orderKeys.all });
      qc.invalidateQueries({ queryKey: productKeys.all });
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

export function useAddPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, ...input }: { orderId: string } & PaymentInput) =>
      getRepositories().orders.addPayment(orderId, input),
    onSuccess: (_order, { orderId }) => {
      qc.invalidateQueries({ queryKey: orderKeys.all });
      qc.invalidateQueries({ queryKey: orderKeys.payments(orderId) });
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}
