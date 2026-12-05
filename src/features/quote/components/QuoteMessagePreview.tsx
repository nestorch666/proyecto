import { Copy, MessageCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { useToast } from "../../../components/ui/toastContext";
import type { Customer, StoreSettings } from "../../../domain/schemas";
import { buildQuoteMessage, buildWhatsAppUrl } from "../../../lib/whatsapp";
import { type QuoteSummary, toQuoteMessageInput } from "../logic";

type Props = {
  open: boolean;
  onClose: () => void;
  summary: QuoteSummary;
  customer: Customer | null;
  settings: StoreSettings;
};

export function QuoteMessagePreview({ open, onClose, ...rest }: Props) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Mensaje de WhatsApp">
      <MessageForm {...rest} />
    </BottomSheet>
  );
}

/** Se monta al abrir el sheet: el texto parte del borrador actual y se puede ajustar. */
function MessageForm({
  summary,
  customer,
  settings,
}: Omit<Props, "open" | "onClose">) {
  const toast = useToast();
  const generated = useMemo(
    () => buildQuoteMessage(toQuoteMessageInput(summary, customer, settings)),
    [summary, customer, settings],
  );
  const [text, setText] = useState(generated);
  const href = buildWhatsAppUrl(text, customer?.phone);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.show("Mensaje copiado");
    } catch {
      toast.show("No se pudo copiar. Selecciona el texto y cópialo.");
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-neutral-600">
        {customer
          ? `Se abrirá el chat con ${customer.name}.`
          : "Sin cliente: WhatsApp te pedirá elegir el contacto."}{" "}
        Puedes ajustar el texto antes de enviarlo.
      </p>
      <label htmlFor="quote-message" className="sr-only">
        Texto del mensaje
      </label>
      <textarea
        id="quote-message"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={12}
        className="min-h-48 w-full rounded-xl border border-neutral-300 bg-neutral-50 p-3 text-base leading-snug outline-none focus:ring-2 focus:ring-pink-500"
      />
      {text !== generated && (
        <Button
          variant="ghost"
          className="self-start"
          onClick={() => setText(generated)}
        >
          Restablecer texto
        </Button>
      )}
      <div className="sticky bottom-0 -mx-4 flex gap-2 bg-white px-4 pt-2">
        <Button variant="secondary" className="flex-1" onClick={copy}>
          <Copy size={20} aria-hidden /> Copiar
        </Button>
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-12 flex-[2] items-center justify-center gap-2 rounded-xl bg-green-600 px-5 text-base font-semibold text-white active:bg-green-800"
        >
          <MessageCircle size={20} aria-hidden /> Abrir WhatsApp
        </a>
      </div>
    </div>
  );
}
