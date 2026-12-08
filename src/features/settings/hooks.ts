import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepositories, resetDemoData } from "../../data";
import type {
  Customer,
  Product,
  StoreSettings,
  Variant,
} from "../../domain/schemas";

export const settingsKeys = { all: ["settings"] as const };

export function useSettings() {
  return useQuery({
    queryKey: settingsKeys.all,
    queryFn: () => getRepositories().settings.get(),
  });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<StoreSettings>) =>
      getRepositories().settings.update(patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: settingsKeys.all }),
  });
}

/** Restaura los datos de demo y refresca todas las consultas. */
export function useResetDemoData() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: resetDemoData,
    onSuccess: () => qc.invalidateQueries(),
  });
}

/** Importa el catálogo del CSV en una sola operación atómica y refresca lo que lo muestra. */
export function useImportCatalog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (plan: { products: Product[]; variants: Variant[] }) =>
      getRepositories().products.importCatalog(plan),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["products"] }),
        qc.invalidateQueries({ queryKey: ["metrics"] }),
      ]),
  });
}

/** Importa los clientes del CSV en una sola operación atómica. */
export function useImportCustomers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (customers: Customer[]) =>
      getRepositories().customers.importMany(customers),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["customers"] }),
        qc.invalidateQueries({ queryKey: ["metrics"] }),
      ]),
  });
}
