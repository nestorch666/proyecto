import { MessageCircle } from "lucide-react";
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
  busy?: boolean;
  /** Marca como avisada a la persona (en todos sus pedidos). */
  onNotified: (person: WaitingPerson) => void;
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
  busy,
  onNotified,
}: Props) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`Volvió la ${size} ${color}`}
    >
      {people.length === 0 ? (
        <p className="py-4 text-center text-sm text-neutral-600">
          Ya avisaste a todas las personas que esperaban.
        </p>
      ) : (
        <ul className="flex flex-col gap-3 pb-2">
          {people.map((person) => (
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
                    onClick={() => onNotified(person)}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-green-600 px-3 text-sm font-semibold text-white"
                  >
                    <MessageCircle size={18} aria-hidden="true" />
                    Avisar por WhatsApp
                  </a>
                )}
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => onNotified(person)}
                >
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
