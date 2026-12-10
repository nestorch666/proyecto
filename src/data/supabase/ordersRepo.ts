import { getSupabase } from "../../lib/supabase";
import { NotFoundError, type OrdersRepo } from "../repositories";
import { getActiveStoreId } from "./context";
import {
  type OrderRow,
  orderFromRow,
  orderInputToRpc,
  paymentFromRow,
} from "./mappers";
import { translateRpcError } from "./orderErrors";
import type { Json } from "./types";

const SELECT = "*, order_items(*)";

/**
 * Pedidos y pagos. Las lecturas son consultas normales (RLS por tienda); TODAS las
 * escrituras pasan por las RPC atómicas de `0003_rpc.sql` (stock, correlativo, abonos) y
 * `0009_public_catalog.sql` (marcar vista, vincular cliente).
 */
export function createSupabaseOrdersRepo(): OrdersRepo {
  async function read(id: string) {
    const { data, error } = await getSupabase()
      .from("orders")
      .select(SELECT)
      .eq("id", id)
      .returns<OrderRow[]>()
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundError("Pedido", id);
    return orderFromRow(data);
  }

  /** Las RPC devuelven el id del pedido; se relee ya con todo aplicado. */
  async function afterRpc(
    call: PromiseLike<{ data: string | null; error: unknown }>,
    id: string,
  ) {
    const { data, error } = await call;
    if (error) {
      throw translateRpcError(
        error as { message?: string; details?: string },
        id,
      );
    }
    return read(data as string);
  }

  return {
    async list(status) {
      let query = getSupabase().from("orders").select(SELECT);
      if (status) query = query.eq("status", status);
      const { data, error } = await query
        .order("created_at", { ascending: false })
        .order("number", { ascending: false })
        .returns<OrderRow[]>();
      if (error) throw error;
      return data.map(orderFromRow);
    },

    get: (id) => read(id),

    async create(input) {
      const storeId = await getActiveStoreId();
      return afterRpc(
        getSupabase().rpc("create_order", {
          p_store_id: storeId,
          p_input: orderInputToRpc(input) as Json,
        }),
        "",
      );
    },

    update: (orderId, input) =>
      afterRpc(
        getSupabase().rpc("update_order", {
          p_order_id: orderId,
          p_input: orderInputToRpc(input) as Json,
        }),
        orderId,
      ),

    markSeen: (orderId) =>
      afterRpc(
        getSupabase().rpc("mark_order_seen", { p_order_id: orderId }),
        orderId,
      ),

    setCustomer: (orderId, customerId) =>
      afterRpc(
        getSupabase().rpc("set_order_customer", {
          p_order_id: orderId,
          p_customer_id: customerId,
        }),
        orderId,
      ),

    // Llega con la tarea 10.2b (función `mark_restock_notified`).
    markRestockNotified: () =>
      Promise.reject(
        new Error("Marcar avisos de reposición con Supabase llega en 10.2b"),
      ),

    transition: (orderId, to) =>
      afterRpc(
        getSupabase().rpc("transition_order", {
          p_order_id: orderId,
          p_to: to,
        }),
        orderId,
      ),

    async listPayments(orderId) {
      const { data, error } = await getSupabase()
        .from("payments")
        .select("*")
        .eq("order_id", orderId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data.map(paymentFromRow);
    },

    addPayment: (orderId, input) =>
      afterRpc(
        getSupabase().rpc("add_payment", {
          p_order_id: orderId,
          p_amount: input.amount,
          p_method: input.method,
        }),
        orderId,
      ),
  };
}
