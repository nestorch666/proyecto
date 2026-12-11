import type { MemberRole } from "./staff";

/**
 * Matriz de permisos de la Etapa 5 (PLAN.md · Fase 11). La base de datos la aplica con
 * RLS y funciones; la app la usa para mostrar u ocultar pantallas y botones, y el mock
 * para comportarse igual que la base.
 *
 * Lo que no aparece aquí (ver catálogo y disponibilidad, clientes, pedidos, Inicio) lo
 * puede hacer cualquier persona activa de la tienda.
 */
export const PERMISSIONS = [
  /** Crear/editar prendas, fotos, tallas, colores, precios, stock manual, publicar/ocultar, categorías, importar. */
  "catalog.manage",
  /** Ajustes de la tienda, incluido el catálogo público. */
  "settings.manage",
  /** Usuarios, invitaciones y roles. */
  "staff.manage",
  /** Historial de actividad. */
  "activity.view",
  /** Panel de administración (`/admin`). */
  "admin.view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MATRIX: Record<MemberRole, readonly Permission[]> = {
  owner: PERMISSIONS,
  catalog_manager: ["catalog.manage", "admin.view"],
  seller: [],
};

export function can(
  role: MemberRole | null | undefined,
  permission: Permission,
): boolean {
  return role ? MATRIX[role].includes(permission) : false;
}

export function permissionsOf(role: MemberRole): Permission[] {
  return [...MATRIX[role]];
}
