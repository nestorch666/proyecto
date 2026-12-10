import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import {
  buildBackInStockMessage,
  buildWhatsAppUrl,
} from "../../../lib/whatsapp";
import type { WaitingPerson } from "../../orders/logic";

type Props = {
  open: boolean;
  onClose: () => void;
  storeName: string;
  productName: string;
  size: string;
  color: string;
  people: readonly WaitingPerson[];
};

/** Quién esperaba esta variante: avisar por WhatsApp o marcar "Ya avisé". */
export function RestockNoticeSheet({
  open,
  onClose,
  storeName,
  productName,
  size,
  color,
  people,
}: Props) {
  // "Ya avisé" solo oculta a la persona mientras la hoja está abierta.
  const [notified, setNotified] = useState<ReadonlySet<string>>(new Set());
  const mark = (key: string) => setNotified((prev) => new Set(prev).add(key));
  const pending = people.filter((p) => !notified.has(p.key));
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`Volvió la ${size} ${color}`}
    >
      {pending.length === 0 ? (
        <p className="py-4 text-center text-sm text-neutral-600">
          Ya avisaste a todas las personas que esperaban.
        </p>
      ) : (
        <ul className="flex flex-col gap-3 pb-2">
          {pending.map((person) => (
            <li
              key={person.key}
              className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-3"
            >
              <p className="font-medium">{person.name ?? "Sin nombre"}</p>
              <div className="flex gap-2">
                {person.phone && (
                  <a
                    href={buildWhatsAppUrl(
                      buildBackInStockMessage({
                        storeName,
                        customerName: person.name,
                        productName,
                        size,
                        color,
                      }),
                      person.phone,
                    )}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => mark(person.key)}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-green-600 px-3 text-sm font-semibold text-white"
                  >
                    <MessageCircle size={18} aria-hidden="true" />
                    Avisar por WhatsApp
                  </a>
                )}
                <Button variant="secondary" onClick={() => mark(person.key)}>
                  Ya avisé
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </BottomSheet>
  );
}
