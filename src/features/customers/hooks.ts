import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { type CustomerInput, getRepositories } from "../../data";
import { useOrders } from "../orders/hooks";
import { inactiveCustomers, staleQuotes } from "./logic";

export const customerKeys = {
  all: ["customers"] as const,
  list: () => ["customers", "list"] as const,
  detail: (id: string) => ["customers", "detail", id] as const,
};

export function useCustomers() {
  return useQuery({
    queryKey: customerKeys.list(),
    queryFn: () => getRepositories().customers.list(),
  });
}

export function useCustomer(id: string | undefined) {
  return useQuery({
    queryKey: customerKeys.detail(id ?? ""),
    queryFn: () => getRepositories().customers.get(id as string),
    enabled: Boolean(id),
  });
}

/** Lanza `DuplicatePhoneError` / `InvalidPhoneError`; la UI los traduce. */
export function useSaveCustomer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CustomerInput) =>
      getRepositories().customers.save(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: customerKeys.all });
      qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

/** Seguimiento de clientas (10.3): inactivas y cotizaciones sin cerrar, calculadas al vuelo. */
export function useFollowUp() {
  const customers = useCustomers();
  const orders = useOrders();
  const now = useMemo(() => new Date(), []);
  const data = useMemo(
    () =>
      customers.data && orders.data
        ? {
            inactive: inactiveCustomers(customers.data, orders.data, now),
            stale: staleQuotes(orders.data, customers.data, now),
          }
        : undefined,
    [customers.data, orders.data, now],
  );
  return {
    data,
    isLoading: customers.isLoading || orders.isLoading,
    isError: customers.isError || orders.isError,
  };
}
