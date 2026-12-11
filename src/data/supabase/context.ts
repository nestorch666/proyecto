import { getSupabase } from "../../lib/supabase";

/**
 * Tienda activa de la sesión (la primera membresía ACTIVA; hoy una persona = una tienda).
 * Se cachea por usuario y se descarta al cambiar la sesión.
 */
let cached: { userId: string; storeId: Promise<string> } | undefined;
let listening = false;

function listenOnce(): void {
  if (listening) return;
  listening = true;
  getSupabase().auth.onAuthStateChange(() => {
    cached = undefined;
  });
}

export async function getActiveStoreId(): Promise<string> {
  listenOnce();
  const sb = getSupabase();
  const { data } = await sb.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error("No hay sesión");
  if (cached?.userId === userId) return cached.storeId;

  const storeId = (async () => {
    const { data: member, error } = await sb
      .from("store_members")
      .select("store_id")
      .eq("user_id", userId)
      // 11.3: una persona suspendida no tiene tienda activa (RLS tampoco la deja leer).
      .eq("status", "active")
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!member) throw new Error("La cuenta no tiene tienda");
    return member.store_id;
  })();
  cached = { userId, storeId };
  // Si falla, no se queda el error en caché.
  storeId.catch(() => {
    if (cached?.storeId === storeId) cached = undefined;
  });
  return storeId;
}

/** Id de la persona con sesión. */
export async function getSessionUserId(): Promise<string> {
  const { data } = await getSupabase().auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error("No hay sesión");
  return userId;
}
