import { MEMBER_ROLE_LABELS } from "../../domain/labels";
import {
  type ActivityEntry,
  type ActivityGroup,
  type MemberRole,
  MemberRoleSchema,
} from "../../domain/staff";

/** Texto para mostrar una entrada del historial. Lógica pura (sin React ni IO). */
export type ActivityView = {
  title: string;
  detail?: string;
  /** Para el ícono y el filtro. */
  group: "catalog" | "settings" | "staff" | "other";
};

const num = (d: Record<string, unknown>, k: string): number | null =>
  typeof d[k] === "number" ? (d[k] as number) : null;
const str = (d: Record<string, unknown>, k: string): string | null =>
  typeof d[k] === "string" ? (d[k] as string) : null;

const roleLabel = (value: unknown): string => {
  const parsed = MemberRoleSchema.safeParse(value);
  return parsed.success ? MEMBER_ROLE_LABELS[parsed.data] : String(value ?? "");
};

const SETTINGS_FIELD_LABELS: Record<string, string> = {
  storeName: "nombre",
  currency: "moneda",
  locale: "idioma",
  defaultDeliveryFee: "delivery",
  whatsappTemplate: "plantilla de WhatsApp",
  reservationDays: "días de apartado",
  paymentInfo: "datos de pago",
  whatsappPhone: "WhatsApp de la tienda",
};

export function describeActivity(
  entry: ActivityEntry,
  money: (cents: number) => string,
): ActivityView {
  const d = entry.details;
  const name = entry.summary ?? "";
  const q = `“${name}”`;
  const priceOrNone = (cents: number | null) =>
    cents === null ? "sin precio" : money(cents);
  const catalog = (title: string, detail?: string): ActivityView => ({
    title,
    detail,
    group: "catalog",
  });
  const staff = (title: string, detail?: string): ActivityView => ({
    title,
    detail,
    group: "staff",
  });

  switch (entry.action) {
    case "product.created":
      return catalog(`Creó la prenda ${q}`);
    case "product.updated": {
      const parts: string[] = [];
      const nameFrom = str(d, "nameFrom");
      if (nameFrom) parts.push(`Antes se llamaba “${nameFrom}”`);
      const catFrom = str(d, "categoryFrom");
      const catTo = str(d, "categoryTo");
      if (catFrom && catTo) parts.push(`Categoría: ${catFrom} → ${catTo}`);
      return catalog(`Editó ${q}`, parts.join(" · ") || undefined);
    }
    case "product.price_changed": {
      const parts = [
        `${priceOrNone(num(d, "from"))} → ${priceOrNone(num(d, "to"))}`,
      ];
      const wf = num(d, "wholesaleFrom");
      const wt = num(d, "wholesaleTo");
      if (wf !== wt) {
        parts.push(`Mayorista: ${priceOrNone(wf)} → ${priceOrNone(wt)}`);
      }
      return catalog(`Cambió el precio de ${q}`, parts.join(" · "));
    }
    case "product.published":
      return catalog(`Publicó ${q}`);
    case "product.hidden":
      return catalog(`Ocultó ${q}`);
    case "product.photo_added":
      return catalog(`Agregó foto a ${q}`);
    case "product.photo_replaced":
      return catalog(`Cambió la foto de ${q}`);
    case "product.photo_removed":
      return catalog(`Quitó la foto de ${q}`);
    case "variant.created": {
      const stock = num(d, "stock");
      return catalog(
        `Agregó ${name}`,
        stock === null ? undefined : `Stock inicial: ${stock}`,
      );
    }
    case "variant.stock_changed":
      return catalog(
        `Ajustó el stock de ${name}`,
        `${num(d, "from") ?? "?"} → ${num(d, "to") ?? "?"}`,
      );
    case "variant.price_changed":
      return catalog(
        `Cambió el precio especial de ${name}`,
        `${priceOrNone(num(d, "from"))} → ${priceOrNone(num(d, "to"))}`,
      );
    case "variant.updated":
      return catalog(
        `Cambió talla o color: ${name}`,
        `Antes: ${str(d, "sizeFrom") ?? ""} ${str(d, "colorFrom") ?? ""}`.trim(),
      );
    case "catalog.imported": {
      const p = num(d, "products") ?? 0;
      const v = num(d, "variants") ?? 0;
      return catalog(
        "Importó el catálogo",
        `${p} ${p === 1 ? "prenda nueva" : "prendas nuevas"}, ${v} ${
          v === 1 ? "variante" : "variantes"
        }`,
      );
    }
    case "catalog.enabled":
      return { title: "Activó el catálogo público", group: "settings" };
    case "catalog.disabled":
      return { title: "Apagó el catálogo público", group: "settings" };
    case "catalog.link_changed": {
      const from = str(d, "from");
      const to = str(d, "to");
      return {
        title: "Cambió el link del catálogo",
        detail: `${from ? `/c/${from}` : "sin link"} → ${to ? `/c/${to}` : "sin link"}`,
        group: "settings",
      };
    }
    case "settings.updated": {
      const fields = Array.isArray(d.fields)
        ? d.fields.map((f) => SETTINGS_FIELD_LABELS[String(f)] ?? String(f))
        : [];
      return {
        title: "Editó los ajustes",
        detail: fields.length ? `Cambió: ${fields.join(", ")}` : undefined,
        group: "settings",
      };
    }
    case "member.invited":
      return staff(`Invitó a ${name}`, `Como ${roleLabel(d.role)}`);
    case "invitation.updated":
      return staff(
        `Cambió la invitación de ${name}`,
        `${roleLabel(d.from)} → ${roleLabel(d.to)}`,
      );
    case "invitation.revoked":
      return staff(`Revocó la invitación de ${name}`);
    case "member.joined":
      return staff(`${name} entró a la tienda`, `Como ${roleLabel(d.role)}`);
    case "member.role_changed":
      return staff(
        `Cambió el rol de ${name}`,
        `${roleLabel(d.from)} → ${roleLabel(d.to)}`,
      );
    case "member.suspended":
      return staff(`Suspendió a ${name}`);
    case "member.reactivated":
      return staff(`Reactivó a ${name}`);
    case "member.removed":
      return staff(`Quitó a ${name} de la tienda`);
    default:
      return { title: entry.action, detail: name || undefined, group: "other" };
  }
}

/** Quién lo hizo: el correo, o "Sistema" si fue desde el SQL Editor. */
export function actorLabel(entry: ActivityEntry, myEmail?: string): string {
  if (!entry.actorEmail) return "Sistema";
  return myEmail && entry.actorEmail === myEmail.toLowerCase()
    ? "Tú"
    : entry.actorEmail;
}

/** Filtros del historial en pantalla → grupos de acciones del repositorio. */
export const HISTORY_FILTERS = [
  { id: "all", label: "Todo", groups: [] },
  {
    id: "catalog",
    label: "Catálogo",
    groups: ["product", "variant", "catalog"],
  },
  { id: "settings", label: "Ajustes", groups: ["settings"] },
  { id: "staff", label: "Personal", groups: ["member", "invitation"] },
] as const satisfies readonly {
  id: string;
  label: string;
  groups: readonly ActivityGroup[];
}[];
export type HistoryFilterId = (typeof HISTORY_FILTERS)[number]["id"];

/**
 * Agrupa por día (zona del dispositivo) conservando el orden: [{day: "2026-12-11", items}].
 * `day` es la fecha local AAAA-MM-DD.
 */
export function groupByDay(
  entries: ActivityEntry[],
): { day: string; items: ActivityEntry[] }[] {
  const out: { day: string; items: ActivityEntry[] }[] = [];
  for (const e of entries) {
    const d = new Date(e.createdAt);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const last = out[out.length - 1];
    if (last?.day === day) last.items.push(e);
    else out.push({ day, items: [e] });
  }
  return out;
}

/** "Hoy", "Ayer" o la fecha larga. */
export function dayLabel(day: string, now: Date = new Date()): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - date.getTime()) / 86_400_000);
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Ayer";
  return new Intl.DateTimeFormat("es", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

/** Mensaje para avisar a la persona invitada (Supabase no envía la invitación). */
export function buildInviteMessage(input: {
  storeName: string;
  email: string;
  role: MemberRole;
  appUrl: string;
}): string {
  return [
    `Hola. Te invité a ${input.storeName} como ${MEMBER_ROLE_LABELS[input.role]}.`,
    "",
    "Para entrar:",
    `1. Abre ${input.appUrl}`,
    `2. Escribe este correo: ${input.email}`,
    "3. Pon el código de 6 dígitos que te llegará por correo.",
  ].join("\n");
}
