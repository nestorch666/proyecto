import type { Session } from "@supabase/supabase-js";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { MemberRole } from "../../domain/staff";
import { getSupabase } from "../../lib/supabase";
import { deviceTimezone, normalizeEmail } from "./logic";

/** Error con el formato de Supabase (Auth o PostgREST) para traducirlo en la UI. */
export type ApiError = { message?: string; status?: number; code?: string };

export type ActiveStore = {
  storeId: string;
  storeName: string;
  /** 11.1: roles fijos (owner, catalog_manager, seller); permisos en la base. */
  role: MemberRole;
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

export function useCreateStore() {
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
    // El acceso pasa de "sin tienda" a "activa" (ver `useAccess`).
    onSuccess: () => qc.invalidateQueries({ queryKey: ["access"] }),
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
