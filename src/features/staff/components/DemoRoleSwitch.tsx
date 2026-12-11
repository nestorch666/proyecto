import { MEMBER_ROLE_LABELS } from "../../../domain/labels";
import { MemberRoleSchema } from "../../../domain/staff";
import { useDemoRole } from "../hooks";

/**
 * Solo en modo demo: entrar como dueña, administradora de catálogo o vendedora para ver
 * la app con los permisos de cada rol. Con Supabase cada persona entra con su correo.
 */
export function DemoRoleSwitch() {
  const demo = useDemoRole();
  if (!demo.enabled) return null;
  return (
    <label className="ml-auto flex items-center gap-1.5 text-xs text-neutral-600">
      <span>Demo:</span>
      <select
        aria-label="Entrar como (demo)"
        className="min-h-11 rounded-lg border border-neutral-300 bg-white px-2 text-sm font-medium text-neutral-900"
        value={demo.role}
        onChange={(e) => {
          const role = MemberRoleSchema.parse(e.target.value);
          void demo.setRole(role);
        }}
      >
        {MemberRoleSchema.options.map((r) => (
          <option key={r} value={r}>
            {MEMBER_ROLE_LABELS[r]}
          </option>
        ))}
      </select>
    </label>
  );
}
