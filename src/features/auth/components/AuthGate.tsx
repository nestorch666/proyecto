import { type ReactNode, useEffect, useRef } from "react";
import { Navigate, Outlet } from "react-router";
import { Button } from "../../../components/ui/Button";
import { Skeleton } from "../../../components/ui/Skeleton";
import { StaffError } from "../../../data";
import { MEMBER_ROLE_LABELS } from "../../../domain/labels";
import type { Access } from "../../../domain/staff";
import { authEnabled } from "../../../lib/supabase";
import { useAcceptInvitation, useAccess, useDemoRole } from "../../staff/hooks";
import { ActiveStoreContext } from "../activeStore";
import { useSession, useSignOut } from "../hooks";
import { AuthLayout } from "./AuthLayout";

function GateSkeleton() {
  return (
    <div className="mx-auto min-h-dvh max-w-md bg-white p-4" aria-busy="true">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="mt-4 h-32 w-full" />
    </div>
  );
}

/**
 * Rutas protegidas. En modo Supabase exige sesión (→ /acceso). En ambos modos pregunta
 * el acceso de la persona (`myAccess`): activa → pasa con su rol; invitada → acepta la
 * invitación; suspendida → pantalla de acceso suspendido; sin tienda → /bienvenida
 * (Supabase) o pantalla de demo.
 */
export function AuthGate() {
  if (!authEnabled) return <AccessGate who="demo" />;
  return <SupabaseGate />;
}

function SupabaseGate() {
  const session = useSession();
  if (session === undefined) return <GateSkeleton />;
  if (session === null) return <Navigate to="/acceso" replace />;
  return <AccessGate who={session.user.id} />;
}

function AccessGate({ who }: { who: string }) {
  const access = useAccess(who);
  if (access.isPending) return <GateSkeleton />;
  if (access.isError) {
    return (
      <div className="mx-auto min-h-dvh max-w-md bg-white p-6 text-center">
        <p className="text-neutral-700">No se pudo cargar tu tienda.</p>
        <Button className="mt-4" onClick={() => access.refetch()}>
          Reintentar
        </Button>
      </div>
    );
  }
  const a = access.data;
  switch (a.status) {
    case "active":
      return (
        <ActiveStoreContext.Provider
          value={{ storeId: a.storeId, storeName: a.storeName, role: a.role }}
        >
          <Outlet />
        </ActiveStoreContext.Provider>
      );
    case "invited":
      return <AcceptInvitation access={a} />;
    case "suspended":
      return (
        <NoAccess
          title="Acceso suspendido"
          subtitle={`Tu acceso a ${a.storeName} está suspendido. Pide a la dueña que lo reactive.`}
        />
      );
    case "none":
      if (authEnabled) return <Navigate to="/bienvenida" replace />;
      return (
        <NoAccess
          title="Sin acceso"
          subtitle="Esta cuenta de demo ya no es parte de la tienda."
        />
      );
  }
}

/** Invitación pendiente para el correo confirmado: se acepta sola al entrar. */
function AcceptInvitation({
  access,
}: {
  access: Extract<Access, { status: "invited" }>;
}) {
  const accept = useAcceptInvitation();
  const started = useRef(false);
  const { mutate } = accept;
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate();
  }, [mutate]);

  if (accept.isError) {
    const message =
      accept.error instanceof StaffError
        ? accept.error.message
        : "No se pudo aceptar la invitación. Intenta de nuevo.";
    return (
      <NoAccess title="No pudimos unirte a la tienda" subtitle={message}>
        <Button fullWidth onClick={() => accept.mutate()}>
          Reintentar
        </Button>
      </NoAccess>
    );
  }
  return (
    <AuthLayout
      title={`Uniéndote a ${access.storeName}`}
      subtitle={`Te invitaron como ${MEMBER_ROLE_LABELS[access.role]}. Un momento…`}
    >
      <div aria-busy="true">
        <Skeleton className="h-12 w-full" />
      </div>
    </AuthLayout>
  );
}

function NoAccess({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <AuthLayout title={title} subtitle={subtitle}>
      <div className="mt-auto flex flex-col gap-3">
        {children}
        {authEnabled ? <SignOutAction /> : <BackToOwner />}
      </div>
    </AuthLayout>
  );
}

function SignOutAction() {
  const signOut = useSignOut();
  return (
    <Button
      variant="secondary"
      fullWidth
      disabled={signOut.isPending}
      onClick={() => signOut.mutate()}
    >
      Cerrar sesión
    </Button>
  );
}

function BackToOwner() {
  const demo = useDemoRole();
  return (
    <Button variant="secondary" fullWidth onClick={() => demo.setRole("owner")}>
      Volver a entrar como dueña (demo)
    </Button>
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
  const access = useAccess(session?.user.id);
  if (session === undefined) return <GateSkeleton />;
  if (session === null) {
    return need === "none" ? <Outlet /> : <Navigate to="/acceso" replace />;
  }
  if (access.isPending) return <GateSkeleton />;
  // Activa, suspendida o invitada: lo resuelve AuthGate en "/".
  if (access.data?.status !== "none") return <Navigate to="/" replace />;
  return need === "store" ? <Outlet /> : <Navigate to="/bienvenida" replace />;
}
