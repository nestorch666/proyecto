import { Lock } from "lucide-react";
import { Link, Outlet } from "react-router";
import { EmptyState } from "../../../components/ui/EmptyState";
import type { Permission } from "../../../domain/permissions";
import { usePermissions } from "../hooks";

/**
 * Guarda de ruta por permiso (11.4). Solo evita mostrar pantallas que la persona no
 * puede usar; la seguridad real está en la base (RLS y funciones).
 */
export function RequirePermission({ permission }: { permission: Permission }) {
  const { can } = usePermissions();
  if (!can(permission)) return <NoPermission />;
  return <Outlet />;
}

export function NoPermission() {
  return (
    <EmptyState
      icon={<Lock size={40} aria-hidden />}
      title="No tienes permiso para ver esto"
      description="Tu rol en la tienda no incluye esta sección. Si la necesitas, pídeselo a la dueña."
      action={
        <Link
          to="/"
          className="inline-flex min-h-12 items-center rounded-xl bg-pink-600 px-5 font-semibold text-white"
        >
          Ir al inicio
        </Link>
      }
    />
  );
}
