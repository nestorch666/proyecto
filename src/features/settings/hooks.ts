import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRepositories, resetDemoData } from "../../data";
import type { StoreSettings } from "../../domain/schemas";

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
