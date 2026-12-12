import {
  AccessSchema,
  type ActivityEntry,
  ActivityEntrySchema,
  type Invitation,
  InvitationSchema,
  type StaffMember,
  StaffMemberSchema,
} from "../../domain/staff";
import { getSupabase } from "../../lib/supabase";
import {
  type ActivityRepo,
  PermissionError,
  type StaffRepo,
} from "../repositories";
import { getActiveStoreId, getSessionUserId } from "./context";
import { translateStaffError } from "./staffErrors";
import type { Database } from "./types";

type ActivityRow = Database["public"]["Tables"]["activity_log"]["Row"];

const ROLE_ORDER = { owner: 0, catalog_manager: 1, seller: 2 } as const;

/**
 * Solo la dueña administra. RLS ya filtra (las demás ven solo su fila y ninguna
 * invitación), pero así la app recibe el mismo `PermissionError` que en el mock.
 */
async function ownerContext(): Promise<{ storeId: string; userId: string }> {
  const [storeId, userId] = await Promise.all([
    getActiveStoreId(),
    getSessionUserId(),
  ]);
  const { data, error } = await getSupabase()
    .from("store_members")
    .select("role, status")
    .eq("store_id", storeId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw translateStaffError(error);
  if (data?.role !== "owner" || data.status !== "active") {
    throw new PermissionError();
  }
  return { storeId, userId };
}

/** Las funciones del personal devuelven un id; aquí solo importa si fallan. */
async function call(
  run: () => PromiseLike<{
    error: { message: string; details?: string; code?: string } | null;
  }>,
): Promise<void> {
  const { error } = await run();
  if (error) throw translateStaffError(error);
}

export function createSupabaseStaffRepo(): StaffRepo {
  const sb = () => getSupabase();
  return {
    async myAccess() {
      const { data, error } = await sb().rpc("my_access");
      if (error) throw translateStaffError(error);
      return AccessSchema.parse(data);
    },
    async acceptInvitation() {
      await call(() => sb().rpc("accept_invitation"));
    },
    async listMembers() {
      const { storeId, userId } = await ownerContext();
      const { data, error } = await sb()
        .from("store_members")
        .select("user_id, email, role, status, created_at")
        .eq("store_id", storeId);
      if (error) throw translateStaffError(error);
      return data
        .map(
          (r): StaffMember =>
            StaffMemberSchema.parse({
              userId: r.user_id,
              email: r.email,
              role: r.role,
              status: r.status,
              isMe: r.user_id === userId,
              createdAt: r.created_at,
            }),
        )
        .sort(
          (a, b) =>
            ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
            a.createdAt.localeCompare(b.createdAt),
        );
    },
    async listInvitations() {
      const { storeId } = await ownerContext();
      const { data, error } = await sb()
        .from("store_invitations")
        .select("id, email, role, created_at")
        .eq("store_id", storeId)
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw translateStaffError(error);
      return data.map(
        (r): Invitation =>
          InvitationSchema.parse({
            id: r.id,
            email: r.email,
            role: r.role,
            createdAt: r.created_at,
          }),
      );
    },
    async invite(email, role) {
      const storeId = await getActiveStoreId();
      await call(() =>
        sb().rpc("invite_member", {
          p_store_id: storeId,
          p_email: email,
          p_role: role,
        }),
      );
    },
    async revokeInvitation(invitationId) {
      await call(() =>
        sb().rpc("revoke_invitation", { p_invitation_id: invitationId }),
      );
    },
    async setRole(userId, role) {
      const storeId = await getActiveStoreId();
      await call(() =>
        sb().rpc("set_member_role", {
          p_store_id: storeId,
          p_user_id: userId,
          p_role: role,
        }),
      );
    },
    async suspend(userId) {
      const storeId = await getActiveStoreId();
      await call(() =>
        sb().rpc("suspend_member", { p_store_id: storeId, p_user_id: userId }),
      );
    },
    async reactivate(userId) {
      const storeId = await getActiveStoreId();
      await call(() =>
        sb().rpc("reactivate_member", {
          p_store_id: storeId,
          p_user_id: userId,
        }),
      );
    },
    async remove(userId) {
      const storeId = await getActiveStoreId();
      await call(() =>
        sb().rpc("remove_member", { p_store_id: storeId, p_user_id: userId }),
      );
    },
  };
}

export function activityFromRow(r: ActivityRow): ActivityEntry {
  const details =
    r.details && typeof r.details === "object" && !Array.isArray(r.details)
      ? r.details
      : {};
  return ActivityEntrySchema.parse({
    id: String(r.id),
    actorId: r.actor_id,
    actorEmail: r.actor_email,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    summary: r.summary,
    details,
    createdAt: r.created_at,
  });
}

export function createSupabaseActivityRepo(): ActivityRepo {
  return {
    async list(filter = {}) {
      const { storeId } = await ownerContext();
      let q = getSupabase()
        .from("activity_log")
        .select("*")
        .eq("store_id", storeId)
        .order("id", { ascending: false })
        .limit(filter.limit ?? 50);
      if (filter.before) q = q.lt("id", Number(filter.before));
      if (filter.actorEmail) q = q.eq("actor_email", filter.actorEmail);
      if (filter.groups && filter.groups.length > 0) {
        q = q.or(filter.groups.map((g) => `action.like.${g}.*`).join(","));
      }
      const { data, error } = await q;
      if (error) throw translateStaffError(error);
      return data.map(activityFromRow);
    },
  };
}
