import {
  ArrowLeft,
  ChevronRight,
  Copy,
  Mail,
  MessageCircle,
  UserPlus,
  Users,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { EmptyState } from "../../../components/ui/EmptyState";
import { IconButton } from "../../../components/ui/IconButton";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useToast } from "../../../components/ui/toastContext";
import {
  MEMBER_ROLE_DESCRIPTIONS,
  MEMBER_ROLE_LABELS,
  MEMBER_STATUS_LABELS,
} from "../../../domain/labels";
import {
  type AssignableRole,
  AssignableRoleSchema,
  type Invitation,
  InviteEmailSchema,
  type MemberRole,
  type StaffMember,
} from "../../../domain/staff";
import { formatDate, initials } from "../../../lib/format";
import { buildWhatsAppUrl } from "../../../lib/whatsapp";
import { useActiveStore } from "../../auth/activeStore";
import {
  useInvitations,
  useInviteMember,
  useReactivateMember,
  useRemoveMember,
  useRevokeInvitation,
  useSetMemberRole,
  useStaffMembers,
  useSuspendMember,
} from "../../staff/hooks";
import { buildInviteMessage } from "../../staff/logic";

const errorText = (e: unknown) =>
  e instanceof Error && e.message ? e.message : "No se pudo completar";

/**
 * Usuarios y permisos (11.5, solo la dueña). Invitar por correo, cambiar rol, suspender,
 * reactivar y quitar. Las reglas (nunca sobre sí misma ni sobre una dueña; siempre una
 * dueña activa) las aplica la base; aquí solo se ofrecen las acciones posibles.
 */
export function UsersPage() {
  const navigate = useNavigate();
  const members = useStaffMembers();
  const invitations = useInvitations();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [selected, setSelected] = useState<StaffMember | null>(null);
  const [selectedInvite, setSelectedInvite] = useState<Invitation | null>(null);

  return (
    <section className="flex flex-col gap-5 pb-20">
      <div className="flex items-center gap-1">
        <IconButton label="Volver" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} aria-hidden />
        </IconButton>
        <h1 className="flex-1 text-xl font-bold">Usuarios y permisos</h1>
      </div>

      <section aria-labelledby="members-title" className="flex flex-col gap-2">
        <h2 id="members-title" className="text-base font-semibold">
          Personas con acceso
        </h2>
        {members.isPending ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            {["a", "b"].map((k) => (
              <Skeleton key={k} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        ) : members.isError ? (
          <EmptyState
            title="No se pudo cargar el personal"
            action={
              <Button onClick={() => members.refetch()}>Reintentar</Button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {members.data.map((m) => (
              <li key={m.userId}>
                <MemberRow member={m} onOpen={() => setSelected(m)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="invites-title" className="flex flex-col gap-2">
        <h2 id="invites-title" className="text-base font-semibold">
          Invitaciones pendientes
        </h2>
        {invitations.isPending ? (
          <Skeleton className="h-14 w-full rounded-xl" />
        ) : (invitations.data ?? []).length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-neutral-300 p-4 text-center">
            <Users size={28} aria-hidden className="text-neutral-400" />
            <p className="text-sm text-neutral-600">
              Invita a quien te ayuda en la tienda. Entrará con su propio correo
              y un código.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {(invitations.data ?? []).map((inv) => (
              <li key={inv.id}>
                <button
                  type="button"
                  onClick={() => setSelectedInvite(inv)}
                  className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-neutral-200 px-3 py-2 text-left active:bg-neutral-50"
                >
                  <Mail size={20} aria-hidden className="text-neutral-500" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {inv.email}
                    </span>
                    <span className="text-xs text-neutral-600">
                      {MEMBER_ROLE_LABELS[inv.role]} · desde el{" "}
                      {formatDate(inv.createdAt)}
                    </span>
                  </span>
                  <ChevronRight size={18} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="fixed inset-x-0 bottom-16 z-10 mx-auto max-w-md px-4 pb-[env(safe-area-inset-bottom)]">
        <Button fullWidth onClick={() => setInviteOpen(true)}>
          <UserPlus size={20} aria-hidden /> Invitar persona
        </Button>
      </div>

      {inviteOpen && <InviteSheet onClose={() => setInviteOpen(false)} />}
      {selected && (
        <MemberSheet member={selected} onClose={() => setSelected(null)} />
      )}
      {selectedInvite && (
        <InvitationSheet
          invitation={selectedInvite}
          onClose={() => setSelectedInvite(null)}
        />
      )}
    </section>
  );
}

function MemberRow({
  member,
  onOpen,
}: {
  member: StaffMember;
  onOpen: () => void;
}) {
  const label = member.email ?? "Sin correo";
  const manageable = !member.isMe && member.role !== "owner";
  const body = (
    <>
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-pink-100 text-sm font-bold text-pink-800"
      >
        {initials(label.replace(/@.*/, "").replace(/[._-]+/g, " ")) || "?"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {label}
          {member.isMe && (
            <span className="ml-1 text-sm font-normal text-neutral-600">
              (tú)
            </span>
          )}
        </span>
        <span className="mt-0.5 flex flex-wrap gap-1">
          <Badge tone={member.role === "owner" ? "info" : "neutral"}>
            {MEMBER_ROLE_LABELS[member.role]}
          </Badge>
          {member.status === "suspended" && (
            <Badge tone="danger">{MEMBER_STATUS_LABELS.suspended}</Badge>
          )}
        </span>
      </span>
    </>
  );
  const cls =
    "flex min-h-16 w-full items-center gap-3 rounded-xl border border-neutral-200 px-3 py-2 text-left";
  if (!manageable) return <div className={cls}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Administrar acceso de ${label}`}
      className={`${cls} active:bg-neutral-50`}
    >
      {body}
      <ChevronRight size={18} aria-hidden />
    </button>
  );
}

function RolePicker({
  value,
  onChange,
}: {
  value: AssignableRole;
  onChange: (role: AssignableRole) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium text-neutral-700">Rol</legend>
      {AssignableRoleSchema.options.map((r) => (
        <label
          key={r}
          className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border p-3 ${
            value === r ? "border-pink-600 bg-pink-50" : "border-neutral-200"
          }`}
        >
          <input
            type="radio"
            name="role"
            value={r}
            checked={value === r}
            onChange={() => onChange(r)}
            className="mt-1 size-5 shrink-0 accent-pink-600"
          />
          <span>
            <span className="block font-semibold">{MEMBER_ROLE_LABELS[r]}</span>
            <span className="text-sm text-neutral-600">
              {MEMBER_ROLE_DESCRIPTIONS[r]}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Compartir instrucciones de entrada (WhatsApp o la hoja de compartir del sistema). */
function useShareInvite() {
  const toast = useToast();
  const store = useActiveStore();
  const message = (email: string, role: MemberRole) =>
    buildInviteMessage({
      storeName: store.storeName,
      email,
      role,
      appUrl: `${window.location.origin}/acceso`,
    });
  return {
    message,
    whatsapp: (email: string, role: MemberRole) =>
      window.open(buildWhatsAppUrl(message(email, role)), "_blank", "noopener"),
    copy: async (email: string, role: MemberRole) => {
      try {
        await navigator.clipboard.writeText(message(email, role));
        toast.show("Mensaje copiado");
      } catch {
        toast.show("No se pudo copiar el mensaje");
      }
    },
  };
}

function ShareButtons({ email, role }: { email: string; role: MemberRole }) {
  const share = useShareInvite();
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="secondary" onClick={() => share.whatsapp(email, role)}>
        <MessageCircle size={18} aria-hidden /> WhatsApp
      </Button>
      <Button variant="secondary" onClick={() => share.copy(email, role)}>
        <Copy size={18} aria-hidden /> Copiar
      </Button>
    </div>
  );
}

function InviteSheet({ onClose }: { onClose: () => void }) {
  const invite = useInviteMember();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AssignableRole>("seller");
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState<{ email: string; role: AssignableRole }>();

  const submit = () => {
    const parsed = InviteEmailSchema.safeParse(email);
    if (!parsed.success) {
      setError("Revisa el correo");
      return;
    }
    invite.mutate(
      { email: parsed.data, role },
      { onSuccess: () => setSent({ email: parsed.data, role }) },
    );
  };

  if (sent) {
    return (
      <BottomSheet open onClose={onClose} title="Invitación registrada">
        <div className="flex flex-col gap-4 pb-2">
          <p className="text-neutral-700">
            <strong>{sent.email}</strong> ya puede entrar como{" "}
            {MEMBER_ROLE_LABELS[sent.role]}. La app no envía correos de
            invitación: avísale con este mensaje.
          </p>
          <ShareButtons email={sent.email} role={sent.role} />
          <Button fullWidth onClick={onClose}>
            Listo
          </Button>
        </div>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet open onClose={onClose} title="Invitar persona">
      <form
        className="flex flex-col gap-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input
          label="Correo"
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="nombre@correo.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setError(undefined);
          }}
          error={error}
          hint="Entrará con este correo y un código de 6 dígitos."
        />
        <RolePicker value={role} onChange={setRole} />
        {invite.isError && (
          <p role="alert" className="text-sm text-red-700">
            {errorText(invite.error)}
          </p>
        )}
        <Button type="submit" fullWidth disabled={invite.isPending}>
          {invite.isPending ? "Guardando…" : "Invitar"}
        </Button>
      </form>
    </BottomSheet>
  );
}

function MemberSheet({
  member,
  onClose,
}: {
  member: StaffMember;
  onClose: () => void;
}) {
  const toast = useToast();
  const setRole = useSetMemberRole();
  const suspend = useSuspendMember();
  const reactivate = useReactivateMember();
  const remove = useRemoveMember();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const busy =
    setRole.isPending ||
    suspend.isPending ||
    reactivate.isPending ||
    remove.isPending;
  const role: AssignableRole =
    member.role === "catalog_manager" ? "catalog_manager" : "seller";
  const label = member.email ?? "esta persona";

  const done = (message: string) => ({
    onSuccess: () => {
      toast.show(message);
      onClose();
    },
    onError: (e: unknown) => toast.show(errorText(e)),
  });

  return (
    <BottomSheet open onClose={onClose} title={label}>
      {confirmRemove ? (
        <div className="flex flex-col gap-4 pb-2">
          <p className="text-neutral-700">
            {label} perderá el acceso a la tienda. Lo que hizo queda en el
            historial. Puedes volver a invitar a esta persona después.
          </p>
          <Button
            variant="danger"
            fullWidth
            disabled={busy}
            onClick={() =>
              remove.mutate(member.userId, done("Persona quitada de la tienda"))
            }
          >
            Sí, quitar acceso
          </Button>
          <Button
            variant="secondary"
            fullWidth
            onClick={() => setConfirmRemove(false)}
          >
            Cancelar
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-5 pb-2">
          <RolePicker
            value={role}
            onChange={(next) => {
              if (next === role) return;
              setRole.mutate(
                { userId: member.userId, role: next },
                done(`Ahora es ${MEMBER_ROLE_LABELS[next]}`),
              );
            }}
          />
          {member.status === "active" ? (
            <div className="flex flex-col gap-1">
              <Button
                variant="secondary"
                fullWidth
                disabled={busy}
                onClick={() =>
                  suspend.mutate(member.userId, done("Acceso suspendido"))
                }
              >
                Suspender acceso
              </Button>
              <p className="text-xs text-neutral-600">
                No podrá entrar hasta que la reactives. No se borra nada.
              </p>
            </div>
          ) : (
            <Button
              fullWidth
              disabled={busy}
              onClick={() =>
                reactivate.mutate(member.userId, done("Acceso reactivado"))
              }
            >
              Reactivar acceso
            </Button>
          )}
          <Button
            variant="ghost"
            fullWidth
            className="text-red-700"
            disabled={busy}
            onClick={() => setConfirmRemove(true)}
          >
            Quitar de la tienda
          </Button>
        </div>
      )}
    </BottomSheet>
  );
}

function InvitationSheet({
  invitation,
  onClose,
}: {
  invitation: Invitation;
  onClose: () => void;
}) {
  const toast = useToast();
  const revoke = useRevokeInvitation();
  return (
    <BottomSheet open onClose={onClose} title={invitation.email}>
      <div className="flex flex-col gap-4 pb-2">
        <p className="text-neutral-700">
          Rol: {MEMBER_ROLE_LABELS[invitation.role]}. Cuando entre con este
          correo quedará dentro de la tienda.
        </p>
        <ShareButtons email={invitation.email} role={invitation.role} />
        <Button
          variant="ghost"
          fullWidth
          className="text-red-700"
          disabled={revoke.isPending}
          onClick={() =>
            revoke.mutate(invitation.id, {
              onSuccess: () => {
                toast.show("Invitación revocada");
                onClose();
              },
              onError: (e) => toast.show(errorText(e)),
            })
          }
        >
          Revocar invitación
        </Button>
      </div>
    </BottomSheet>
  );
}
