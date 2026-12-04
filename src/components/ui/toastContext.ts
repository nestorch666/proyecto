import { createContext, useContext } from "react";

export type ToastApi = { show: (message: string) => void };

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast requiere <ToastProvider>");
  return ctx;
}
