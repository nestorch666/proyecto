import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useContext, useState } from "react";
import {
  type DemoRole,
  getDemoRole,
  getRepositories,
  isDemo,
  setDemoRole,
} from "../../data";
import { can, type Permission } from "../../domain/permissions";
import type {
  ActivityFilter,
  AssignableRole,
  MemberRole,
} from "../../domain/staff";
import { ActiveStoreContext } from "../auth/activeStore";

export const staffKeys = {
  /** `who`: id de la persona con sesión (o "demo"). */
  access: (who: string) => ["access", who] as const,
  members: ["staff", "members"] as const,
  invitations: ["staff", "invitations"] as const,
  activity: (filter: ActivityFilter) => ["activity", filter] as const,
  activityAll: ["activity"] as const,
};

const ACTIVITY_PAGE = 30;

/** Estado de acceso de la persona con sesión (activa, suspendida, invitada o sin tienda). */
export function useAccess(who: string | undefined) {
  return useQuery({
    queryKey: staffKeys.access(who ?? ""),
    enabled: who !== undefined,
    queryFn: () => getRepositories().staff.myAccess(),
  });
}

export function useAcceptInvitation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => getRepositories().staff.acceptInvitation(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["access"] }),
  });
}

/** Rol de la persona activa y qué puede hacer (para mostrar u ocultar; la base decide). */
export function usePermissions(): {
  role: MemberRole | null;
  can: (permission: Permission) => boolean;
} {
  const store = useContext(ActiveStoreContext);
  const role = store?.role ?? null;
  return { role, can: (p) => can(role, p) };
}

/** Solo demo: cambiar de cuenta (dueña, catálogo o ventas) para probar los permisos. */
export function useDemoRole(): {
  enabled: boolean;
  role: DemoRole;
  setRole: (role: DemoRole) => Promise<void>;
} {
  const qc = useQueryClient();
  const [role, setLocal] = useState<DemoRole>(() =>
    isDemo ? getDemoRole() : "owner",
  );
  return {
    enabled: isDemo,
    role,
    setRole: async (next) => {
      setDemoRole(next);
      setLocal(next);
      // Otra persona: nada de lo cacheado vale (permisos, personal, historial).
      await qc.invalidateQueries();
    },
  };
}

export function useStaffMembers(enabled = true) {
  return useQuery({
    queryKey: staffKeys.members,
    // Una persona invitada puede entrar en cualquier momento.
    staleTime: 0,
    enabled,
    queryFn: () => getRepositories().staff.listMembers(),
  });
}

export function useInvitations(enabled = true) {
  return useQuery({
    queryKey: staffKeys.invitations,
    enabled,
    queryFn: () => getRepositories().staff.listInvitations(),
  });
}

/** Toda acción sobre el personal refresca personal, invitaciones e historial. */
function useStaffMutation<T>(fn: (input: T) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation<void, Error, T>({
    mutationFn: fn,
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["staff"] }),
        qc.invalidateQueries({ queryKey: staffKeys.activityAll }),
      ]);
    },
  });
}

export const useInviteMember = () =>
  useStaffMutation((i: { email: string; role: AssignableRole }) =>
    getRepositories().staff.invite(i.email, i.role),
  );
export const useRevokeInvitation = () =>
  useStaffMutation((id: string) =>
    getRepositories().staff.revokeInvitation(id),
  );
export const useSetMemberRole = () =>
  useStaffMutation((i: { userId: string; role: AssignableRole }) =>
    getRepositories().staff.setRole(i.userId, i.role),
  );
export const useSuspendMember = () =>
  useStaffMutation((userId: string) => getRepositories().staff.suspend(userId));
export const useReactivateMember = () =>
  useStaffMutation((userId: string) =>
    getRepositories().staff.reactivate(userId),
  );
export const useRemoveMember = () =>
  useStaffMutation((userId: string) => getRepositories().staff.remove(userId));

/** Historial por páginas (más recientes primero). */
export function useActivityFeed(
  filter: Omit<ActivityFilter, "before" | "limit"> = {},
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: staffKeys.activity(filter),
    enabled,
    // Lo anotan otros módulos (catálogo, ajustes) y la base: siempre fresco al abrir.
    staleTime: 0,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      getRepositories().activity.list({
        ...filter,
        before: pageParam,
        limit: ACTIVITY_PAGE,
      }),
    getNextPageParam: (last) =>
      last.length < ACTIVITY_PAGE ? undefined : last[last.length - 1].id,
  });
}
