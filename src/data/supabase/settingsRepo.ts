import { StoreSettingsSchema } from "../../domain/schemas";
import { getSupabase } from "../../lib/supabase";
import { NotFoundError, type SettingsRepo } from "../repositories";
import { getActiveStoreId } from "./context";
import { settingsFromRow, settingsToUpdate } from "./mappers";

/** Ajustes de la tienda activa (los necesitan el formato de dinero y el catálogo). */
export function createSupabaseSettingsRepo(): SettingsRepo {
  async function load() {
    const storeId = await getActiveStoreId();
    const { data, error } = await getSupabase()
      .from("settings")
      .select("*")
      .eq("store_id", storeId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new NotFoundError("Ajustes", storeId);
    return { storeId, current: settingsFromRow(data) };
  }

  return {
    async get() {
      return (await load()).current;
    },
    async update(patch) {
      const { storeId, current } = await load();
      const next = StoreSettingsSchema.parse({ ...current, ...patch });
      const { data, error } = await getSupabase()
        .from("settings")
        .update(settingsToUpdate(next))
        .eq("store_id", storeId)
        .select()
        .single();
      if (error) throw error;
      return settingsFromRow(data);
    },
  };
}
