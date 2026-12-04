import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type CustomerInput, getRepositories } from "../../data";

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
