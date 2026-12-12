import { z } from "zod";
import type { ActivityDraft } from "../../domain/activity";
import { can, type Permission } from "../../domain/permissions";
import {
  type Access,
  type ActivityEntry,
  ActivityEntrySchema,
  AssignableRoleSchema,
  type Invitation,
  InviteEmailSchema,
  MemberRoleSchema,
  MemberStatusSchema,
  type StaffMember,
} from "../../domain/staff";
import {
  type ActivityRepo,
  NotFoundError,
  PermissionError,
  StaffError,
  type StaffRepo,
} from "../repositories";
import type { StorageLike } from "./memoryRepos";

/**
 * Personal e historial del modo demo (11.3). Es la especificación ejecutable de las reglas
 * de `0011_staff_access.sql` y `0012_activity_log.sql`: quién puede qué, invitaciones,
 * suspensión y qué se anota en el historial.
 *
 * La "persona con sesión" del demo se elige con el selector de rol (solo demo): hay una
 * cuenta de demo por rol.
 */
export const STAFF_STORAGE_KEY = "crm-tienda:demo-staff:v1";
export const DEMO_ROLE_KEY = "crm-tienda:demo-role";
export const DEMO_STORE_ID = "demo";
/** Entradas que guarda el demo (las más recientes). */
const MAX_ACTIVITY = 500;

export const DEMO_ACCOUNTS = {
  owner: { userId: "demo-owner", email: "duena@demo.local" },
  catalog_manager: { userId: "demo-catalog", email: "catalogo@demo.local" },
  seller: { userId: "demo-seller", email: "ventas@demo.local" },
} as const;
export type DemoRole = keyof typeof DEMO_ACCOUNTS;

const StoredMemberSchema = z.object({
  userId: z.string(),
  email: z.string().nullable(),
  role: MemberRoleSchema,
  status: MemberStatusSchema,
  createdAt: z.string(),
});
type StoredMember = z.infer<typeof StoredMemberSchema>;

const StoredInvitationSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: AssignableRoleSchema,
  status: z.enum(["pending", "accepted", "revoked"]),
  createdAt: z.string(),
});
type StoredInvitation = z.infer<typeof StoredInvitationSchema>;

const StaffStateSchema = z.object({
  version: z.literal(1),
  members: z.array(StoredMemberSchema),
  invitations: z.array(StoredInvitationSchema),
  activity: z.array(ActivityEntrySchema),
  nextActivityId: z.number().int().min(1),
});
type StaffState = z.infer<typeof StaffStateSchema>;

function seedStaff(now: Date): StaffState {
  const at = (minutesAgo: number) =>
    new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  return {
    version: 1,
    members: [
      {
        ...DEMO_ACCOUNTS.owner,
        role: "owner",
        status: "active",
        createdAt: at(60 * 24 * 90),
      },
      {
        ...DEMO_ACCOUNTS.catalog_manager,
        role: "catalog_manager",
        status: "active",
        createdAt: at(60 * 24 * 30),
      },
      {
        ...DEMO_ACCOUNTS.seller,
        role: "seller",
        status: "active",
        createdAt: at(60 * 24 * 7),
      },
    ],
    invitations: [],
    activity: [],
    nextActivityId: 1,
  };
}

export type MemoryStaff = {
  staff: StaffRepo;
  activity: ActivityRepo;
  /** Anota en el historial como la persona actual (sin latencia ni permisos). */
  log(drafts: ActivityDraft[]): void;
  /** Lanza `PermissionError` si la persona actual no está activa o no tiene el permiso. */
  ensure(permission?: Permission): void;
  setDemoRole(role: DemoRole): void;
  demoRole(): DemoRole;
  reset(): void;
};

export function createMemoryStaff(deps: {
  storage: StorageLike | null;
  now: () => Date;
  newId: () => string;
  sleep: () => Promise<void>;
  storeName: () => string;
}): MemoryStaff {
  const { storage, now, newId, sleep } = deps;

  function load(): StaffState {
    try {
      const raw = storage?.getItem(STAFF_STORAGE_KEY);
      if (raw) {
        const parsed = StaffStateSchema.safeParse(JSON.parse(raw));
        if (parsed.success) return parsed.data;
      }
    } catch {
      // JSON corrupto: se parte de la semilla
    }
    return seedStaff(now());
  }
  let state = load();

  function persist(): void {
    try {
      storage?.setItem(STAFF_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // cuota llena o storage bloqueado: la demo sigue en memoria
    }
  }

  function readRole(): DemoRole {
    try {
      const parsed = MemberRoleSchema.safeParse(
        storage?.getItem(DEMO_ROLE_KEY),
      );
      if (parsed.success) return parsed.data;
    } catch {
      // storage bloqueado
    }
    return "owner";
  }
  let role: DemoRole = readRole();

  const actor = () => DEMO_ACCOUNTS[role];
  const me = (): StoredMember | undefined =>
    state.members.find((m) => m.userId === actor().userId);

  function ensure(permission?: Permission): void {
    const m = me();
    if (m === undefined || m.status === "suspended") {
      throw new PermissionError();
    }
    if (permission && !can(m.role, permission)) throw new PermissionError();
  }

  function log(drafts: ActivityDraft[]): void {
    if (drafts.length === 0) return;
    const createdAt = now().toISOString();
    for (const d of drafts) {
      state.activity.push({
        id: String(state.nextActivityId++),
        actorId: actor().userId,
        actorEmail: actor().email,
        action: d.action,
        entityType: d.entityType,
        entityId: d.entityId,
        summary: d.summary,
        details: structuredClone(d.details),
        createdAt,
      });
    }
    if (state.activity.length > MAX_ACTIVITY) {
      state.activity.splice(0, state.activity.length - MAX_ACTIVITY);
    }
    persist();
  }

  /** Persona sobre la que actúa la dueña (mismas reglas que `check_member_target`). */
  function target(userId: string): StoredMember {
    ensure("staff.manage");
    if (userId === actor().userId) throw new StaffError("cannot_change_self");
    const m = state.members.find((x) => x.userId === userId);
    if (!m) throw new StaffError("not_found");
    if (m.role === "owner") throw new StaffError("cannot_change_owner");
    return m;
  }

  const memberEntry = (
    action: string,
    m: StoredMember,
    details: Record<string, unknown> = {},
  ): ActivityDraft => ({
    action,
    entityType: "member",
    entityId: m.userId,
    summary: m.email,
    details,
  });

  /** Latencia simulada, luego la acción; persiste al final. */
  async function write<T>(fn: () => T): Promise<T> {
    await sleep();
    const result = fn();
    persist();
    return structuredClone(result);
  }
  async function read<T>(fn: () => T): Promise<T> {
    await sleep();
    return structuredClone(fn());
  }

  const ROLE_ORDER = { owner: 0, catalog_manager: 1, seller: 2 } as const;

  const staff: StaffRepo = {
    myAccess: () =>
      read((): Access => {
        const m = me();
        const storeName = deps.storeName();
        if (m) {
          return {
            status: m.status,
            storeId: DEMO_STORE_ID,
            storeName,
            role: m.role,
          };
        }
        const inv = pendingFor(actor().email);
        if (inv) return { status: "invited", storeName, role: inv.role };
        return { status: "none" };
      }),
    acceptInvitation: () =>
      write(() => {
        if (me()) return;
        const inv = pendingFor(actor().email);
        if (!inv) return;
        const member: StoredMember = {
          ...actor(),
          role: inv.role,
          status: "active",
          createdAt: now().toISOString(),
        };
        state.members.push(member);
        inv.status = "accepted";
        log([memberEntry("member.joined", member, { role: member.role })]);
      }),
    listMembers: () =>
      read(() => {
        ensure("staff.manage");
        return [...state.members]
          .sort(
            (a, b) =>
              ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
              a.createdAt.localeCompare(b.createdAt),
          )
          .map(
            (m): StaffMember => ({ ...m, isMe: m.userId === actor().userId }),
          );
      }),
    listInvitations: () =>
      read(() => {
        ensure("staff.manage");
        return state.invitations
          .filter((i) => i.status === "pending")
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map(
            ({ id, email, role, createdAt }): Invitation => ({
              id,
              email,
              role,
              createdAt,
            }),
          );
      }),
    invite: (rawEmail, inviteRole) =>
      write(() => {
        ensure("staff.manage");
        const email = InviteEmailSchema.safeParse(rawEmail);
        if (!email.success) throw new StaffError("invalid_email");
        const role = AssignableRoleSchema.parse(inviteRole);
        if (state.members.some((m) => m.email === email.data)) {
          throw new StaffError("already_member");
        }
        const pending = pendingFor(email.data);
        if (pending) {
          if (pending.role !== role) {
            log([
              {
                action: "invitation.updated",
                entityType: "invitation",
                entityId: pending.id,
                summary: pending.email,
                details: { from: pending.role, to: role },
              },
            ]);
            pending.role = role;
          }
          return;
        }
        const inv: StoredInvitation = {
          id: newId(),
          email: email.data,
          role,
          status: "pending",
          createdAt: now().toISOString(),
        };
        state.invitations.push(inv);
        log([
          {
            action: "member.invited",
            entityType: "invitation",
            entityId: inv.id,
            summary: inv.email,
            details: { role },
          },
        ]);
      }),
    revokeInvitation: (invitationId) =>
      write(() => {
        ensure("staff.manage");
        const inv = state.invitations.find((i) => i.id === invitationId);
        if (!inv) throw new NotFoundError("Invitación", invitationId);
        if (inv.status !== "pending") return;
        inv.status = "revoked";
        log([
          {
            action: "invitation.revoked",
            entityType: "invitation",
            entityId: inv.id,
            summary: inv.email,
            details: { role: inv.role },
          },
        ]);
      }),
    setRole: (userId, nextRole) =>
      write(() => {
        const m = target(userId);
        const to = AssignableRoleSchema.parse(nextRole);
        if (m.role === to) return;
        log([memberEntry("member.role_changed", m, { from: m.role, to })]);
        m.role = to;
      }),
    suspend: (userId) =>
      write(() => {
        const m = target(userId);
        if (m.status === "suspended") return;
        m.status = "suspended";
        log([memberEntry("member.suspended", m)]);
      }),
    reactivate: (userId) =>
      write(() => {
        const m = target(userId);
        if (m.status === "active") return;
        m.status = "active";
        log([memberEntry("member.reactivated", m)]);
      }),
    remove: (userId) =>
      write(() => {
        const m = target(userId);
        state.members = state.members.filter((x) => x !== m);
        log([memberEntry("member.removed", m, { role: m.role })]);
      }),
  };

  function pendingFor(email: string): StoredInvitation | undefined {
    return state.invitations
      .filter((i) => i.email === email && i.status === "pending")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  }

  const activity: ActivityRepo = {
    list: (filter = {}) =>
      read(() => {
        ensure("activity.view");
        const limit = filter.limit ?? 50;
        const before = filter.before ? Number(filter.before) : undefined;
        const groups = filter.groups ?? [];
        return state.activity
          .filter(
            (e) =>
              (before === undefined || Number(e.id) < before) &&
              (groups.length === 0 ||
                groups.some((g) => e.action.startsWith(`${g}.`))) &&
              (!filter.actorEmail || e.actorEmail === filter.actorEmail),
          )
          .sort((a, b) => Number(b.id) - Number(a.id))
          .slice(0, limit)
          .map((e): ActivityEntry => e);
      }),
  };

  return {
    staff,
    activity,
    log,
    ensure,
    setDemoRole(next) {
      role = next;
      try {
        storage?.setItem(DEMO_ROLE_KEY, next);
      } catch {
        // storage bloqueado: el cambio vale para esta pestaña
      }
    },
    demoRole: () => role,
    reset() {
      state = seedStaff(now());
      persist();
    },
  };
}
