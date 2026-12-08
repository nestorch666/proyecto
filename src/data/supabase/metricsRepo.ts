import { getSupabase } from "../../lib/supabase";
import type { MetricsRepo } from "../repositories";
import { getActiveStoreId } from "./context";
import { dashboardFromRpc } from "./metricsMapper";

/** Contadores y panel de Inicio de la tienda activa. */
export function createSupabaseMetricsRepo(): MetricsRepo {
  async function count(table: "products" | "customers" | "orders") {
    const { count: n, error } = await getSupabase()
      .from(table)
      .select("id", { count: "exact", head: true });
    if (error) throw error;
    return n ?? 0;
  }

  return {
    async counts() {
      const [products, customers, orders] = await Promise.all([
        count("products"),
        count("customers"),
        count("orders"),
      ]);
      return { products, customers, orders };
    },

    async dashboard() {
      const storeId = await getActiveStoreId();
      // Sin `p_tz`: la base usa la zona horaria de la tienda (no la del dispositivo).
      const { data, error } = await getSupabase().rpc("dashboard_metrics", {
        p_store_id: storeId,
      });
      if (error) throw error;
      return dashboardFromRpc(data);
    },
  };
}
