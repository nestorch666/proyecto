import type { Session } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getSupabase } from "../../lib/supabase";
import { deviceTimezone, normalizeEmail } from "./logic";

/** Error con el formato de Supabase (Auth o PostgREST) para traducirlo en la UI. */
export type ApiError = { message?: string; status?: number; code?: string };

export const authKeys = {
  myStore: (userId: string | undefined) => ["my-store", userId] as const,
};

export type ActiveStore = {
  storeId: string;
  storeName: string;
  /** 11.1: roles fijos (owner, catalog_manager, seller); permisos en la base. */
  role: "owner" | "catalog_manager" | "seller";
};

/** Sesión actual (`undefined` mientras se lee del dispositivo). */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const sb = getSupabase();
    let alive = true;
    sb.auth.getSession().then(({ data }) => {
      if (alive) setSession(data.session);
    });
    const { data } = sb.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return session;
}

/** Tienda de la persona con sesión; `null` si aún no creó la suya (onboarding). */
export function useMyStore(userId: string | undefined) {
  return useQuery({
    queryKey: authKeys.myStore(userId),
    enabled: userId !== undefined,
    queryFn: async (): Promise<ActiveStore | null> => {
      const sb = getSupabase();
      const member = await sb
        .from("store_members")
        .select("store_id, role")
        .limit(1)
        .maybeSingle();
      if (member.error) throw member.error;
      if (!member.data) return null;
      const settings = await sb
        .from("settings")
        .select("store_name")
        .eq("store_id", member.data.store_id)
        .single();
      if (settings.error) throw settings.error;
      return {
        storeId: member.data.store_id,
        storeName: settings.data.store_name,
        role: member.data.role,
      };
    },
  });
}

/** Envía el código de 6 dígitos al correo (crea la cuenta si no existe). */
export function useSendOtp() {
  return useMutation<void, ApiError, string>({
    mutationFn: async (email) => {
      const { error } = await getSupabase().auth.signInWithOtp({
        email: normalizeEmail(email),
        options: { shouldCreateUser: true },
      });
      if (error) throw error;
    },
  });
}

export function useVerifyOtp() {
  return useMutation<void, ApiError, { email: string; code: string }>({
    mutationFn: async ({ email, code }) => {
      const { error } = await getSupabase().auth.verifyOtp({
        email: normalizeEmail(email),
        token: code,
        type: "email",
      });
      if (error) throw error;
    },
  });
}

export function useCreateStore(userId: string | undefined) {
  const qc = useQueryClient();
  return useMutation<
    string,
    ApiError,
    { name: string; currency: string; locale: string }
  >({
    mutationFn: async ({ name, currency, locale }) => {
      const { data, error } = await getSupabase().rpc("create_store", {
        p_name: name.trim(),
        p_currency: currency,
        p_locale: locale,
        p_timezone: deviceTimezone(),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: authKeys.myStore(userId) }),
  });
}

export function useSignOut() {
  const qc = useQueryClient();
  return useMutation<void, ApiError>({
    mutationFn: async () => {
      const { error } = await getSupabase().auth.signOut();
      if (error) throw error;
    },
    // Al salir se descarta todo lo cacheado: la próxima persona no ve datos ajenos.
    onSuccess: () => qc.clear(),
  });
}
