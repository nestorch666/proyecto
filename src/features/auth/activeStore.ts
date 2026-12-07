import { createContext, useContext } from "react";
import type { ActiveStore } from "./hooks";

export const ActiveStoreContext = createContext<ActiveStore | null>(null);

/** Tienda activa (solo dentro de rutas protegidas, modo Supabase). */
export function useActiveStore(): ActiveStore {
  const store = useContext(ActiveStoreContext);
  if (!store) throw new Error("useActiveStore fuera de AuthGate");
  return store;
}
