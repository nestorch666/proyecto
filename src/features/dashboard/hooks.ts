import { useQuery } from "@tanstack/react-query";
import { getRepositories } from "../../data";

export const metricsKeys = {
  counts: ["metrics", "counts"] as const,
  dashboard: ["metrics", "dashboard"] as const,
};

export function useCounts() {
  return useQuery({
    queryKey: metricsKeys.counts,
    queryFn: () => getRepositories().metrics.counts(),
  });
}

export function useDashboard() {
  return useQuery({
    queryKey: metricsKeys.dashboard,
    queryFn: () => getRepositories().metrics.dashboard(),
  });
}
