import { MessageCircle } from "lucide-react";
import { Link } from "react-router";
import { buildWhatsAppUrl } from "../../../lib/whatsapp";
import { orderPath } from "../../orders/paths";
import type { FollowUp } from "../logic";

type Props = {
  person: FollowUp;
  /** Qué significa "hace N días" (p. ej. "Última compra"). */
  caption: string;
  message: string;
};

/** Fila de seguimiento: quién, desde cuándo y botón "Escribir" con el mensaje listo. */
export function FollowUpRow({ person, caption, message }: Props) {
  const to = person.customerId
    ? `/clientes/${person.customerId}`
    : person.orderId
      ? orderPath(person.orderId)
      : undefined;
  const body = (
    <>
      <span className="block truncate font-semibold">
        {person.name ?? "Sin nombre"}
      </span>
      <span className="block text-sm text-neutral-700">
        {caption} hace {person.days} d
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-2 rounded-xl border border-neutral-200 p-2 pl-3">
      {to ? (
        <Link to={to} className="min-h-11 min-w-0 flex-1 py-0.5">
          {body}
        </Link>
      ) : (
        <div className="min-w-0 flex-1">{body}</div>
      )}
      {person.phone ? (
        <a
          href={buildWhatsAppUrl(message, person.phone)}
          target="_blank"
          rel="noreferrer"
          aria-label={`Escribir a ${person.name ?? "esta persona"}`}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-green-600 px-3 text-sm font-semibold text-white"
        >
          <MessageCircle size={18} aria-hidden="true" />
          Escribir
        </a>
      ) : (
        <span className="shrink-0 px-2 text-xs text-neutral-600">
          Sin teléfono
        </span>
      )}
    </li>
  );
}
