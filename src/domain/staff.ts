import { z } from "zod";

/**
 * Personal de la tienda (Etapa 5). Roles fijos: dueña, administradora de catálogo y
 * vendedora. La seguridad real vive en la base (RLS + funciones); esto es el modelo que
 * comparten el mock y Supabase.
 */
export const MemberRoleSchema = z.enum(["owner", "catalog_manager", "seller"]);
export type MemberRole = z.infer<typeof MemberRoleSchema>;

/** Roles que se pueden asignar a otra persona (una dueña no se crea desde la app). */
export const AssignableRoleSchema = z.enum(["catalog_manager", "seller"]);
export type AssignableRole = z.infer<typeof AssignableRoleSchema>;

export const MemberStatusSchema = z.enum(["active", "suspended"]);
export type MemberStatus = z.infer<typeof MemberStatusSchema>;

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Correo inválido");

export const InviteEmailSchema = email;

export const StaffMemberSchema = z.object({
  userId: z.string().min(1),
  email: z.string().nullable(),
  role: MemberRoleSchema,
  status: MemberStatusSchema,
  /** La persona con sesión (no puede cambiar su propio acceso). */
  isMe: z.boolean(),
  createdAt: z.string(),
});
export type StaffMember = z.infer<typeof StaffMemberSchema>;

export const InvitationSchema = z.object({
  id: z.string().min(1),
  email,
  role: AssignableRoleSchema,
  createdAt: z.string(),
});
export type Invitation = z.infer<typeof InvitationSchema>;

/** Qué puede hacer la persona con sesión (`my_access` en Supabase). */
export const AccessSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("active"),
    storeId: z.string(),
    storeName: z.string(),
    role: MemberRoleSchema,
  }),
  z.object({
    status: z.literal("suspended"),
    storeId: z.string(),
    storeName: z.string(),
    role: MemberRoleSchema,
  }),
  z.object({
    status: z.literal("invited"),
    storeName: z.string(),
    role: MemberRoleSchema,
  }),
  z.object({ status: z.literal("none") }),
]);
export type Access = z.infer<typeof AccessSchema>;

export const ActivityEntrySchema = z.object({
  id: z.string(),
  actorId: z.string().nullable(),
  actorEmail: z.string().nullable(),
  action: z.string().regex(/^[a-z_]+\.[a-z_]+$/),
  entityType: z.string(),
  entityId: z.string().nullable(),
  summary: z.string().nullable(),
  details: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});
export type ActivityEntry = z.infer<typeof ActivityEntrySchema>;

/** Grupos de acciones para filtrar el historial (prefijo de `action`). */
export const ACTIVITY_GROUPS = [
  "product",
  "variant",
  "catalog",
  "settings",
  "member",
  "invitation",
] as const;
export type ActivityGroup = (typeof ACTIVITY_GROUPS)[number];

export type ActivityFilter = {
  /** Solo acciones de estos grupos (por prefijo); vacío = todas. */
  groups?: ActivityGroup[];
  /** Solo de esta persona (correo). */
  actorEmail?: string;
  /** Paginación: entradas anteriores a esta (`id` de la última recibida). */
  before?: string;
  /** Máximo por página (por defecto 50). */
  limit?: number;
};
