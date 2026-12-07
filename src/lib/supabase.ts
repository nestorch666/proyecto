import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../data/supabase/types";

/** `true` cuando la app corre contra Supabase (login y tienda obligatorios). */
export const authEnabled = import.meta.env.VITE_DATA_SOURCE === "supabase";

let client: SupabaseClient<Database> | undefined;

/**
 * Cliente único de Supabase. La anon key es pública: la seguridad real son las
 * políticas RLS y las funciones de `supabase/migrations`.
 */
export function getSupabase(): SupabaseClient<Database> {
  if (client) return client;
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (ver .env.example)",
    );
  }
  client = createClient<Database>(url, key, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  return client;
}
