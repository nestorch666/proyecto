import { Navigate, Outlet } from "react-router";
import { Skeleton } from "../../../components/ui/Skeleton";
import { authEnabled } from "../../../lib/supabase";
import { ActiveStoreContext } from "../activeStore";
import { useMyStore, useSession } from "../hooks";

function GateSkeleton() {
  return (
    <div className="mx-auto min-h-dvh max-w-md bg-white p-4" aria-busy="true">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="mt-4 h-32 w-full" />
    </div>
  );
}

/**
 * Rutas protegidas. En modo mock (demo) deja pasar siempre; en modo Supabase exige
 * sesión (→ /acceso) y tienda creada (→ /bienvenida).
 */
export function AuthGate() {
  if (!authEnabled) return <Outlet />;
  return <SupabaseGate />;
}

function SupabaseGate() {
  const session = useSession();
  const store = useMyStore(session?.user.id);

  if (session === undefined) return <GateSkeleton />;
  if (session === null) return <Navigate to="/acceso" replace />;
  if (store.isPending) return <GateSkeleton />;
  if (store.isError) {
    return (
      <div className="mx-auto min-h-dvh max-w-md bg-white p-6 text-center">
        <p className="text-neutral-700">No se pudo cargar tu tienda.</p>
        <button
          type="button"
          className="mt-4 min-h-12 rounded-xl bg-pink-600 px-5 font-semibold text-white"
          onClick={() => store.refetch()}
        >
          Reintentar
        </button>
      </div>
    );
  }
  if (store.data === null) return <Navigate to="/bienvenida" replace />;
  return (
    <ActiveStoreContext.Provider value={store.data}>
      <Outlet />
    </ActiveStoreContext.Provider>
  );
}

/** Pantallas de acceso/alta: en demo no existen; con tienda ya creada, van al panel. */
export function GuestGate({
  need,
}: {
  /** "none": solo sin sesión (acceso). "store": con sesión pero sin tienda (alta). */
  need: "none" | "store";
}) {
  if (!authEnabled) return <Navigate to="/" replace />;
  return <SupabaseGuest need={need} />;
}

function SupabaseGuest({ need }: { need: "none" | "store" }) {
  const session = useSession();
  const store = useMyStore(session?.user.id);
  if (session === undefined) return <GateSkeleton />;
  if (session === null) {
    return need === "none" ? <Outlet /> : <Navigate to="/acceso" replace />;
  }
  if (store.isPending) return <GateSkeleton />;
  if (store.data) return <Navigate to="/" replace />;
  return need === "store" ? <Outlet /> : <Navigate to="/bienvenida" replace />;
}
