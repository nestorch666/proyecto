import { ArrowLeft, Copy, ExternalLink, Share2 } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { IconButton } from "../../../components/ui/IconButton";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { Stepper } from "../../../components/ui/Stepper";
import { useToast } from "../../../components/ui/toastContext";
import type { StoreSettings } from "../../../domain/schemas";
import {
  CURRENCY_OPTIONS,
  DEFAULT_WHATSAPP_TEMPLATE,
  MAX_RESERVATION_DAYS,
  MIN_RESERVATION_DAYS,
} from "../../../domain/settings";
import { buildWhatsAppUrl } from "../../../lib/whatsapp";
import { CsvImport, type ImportKind } from "../components/CsvImport";
import { useResetDemoData, useSettings, useUpdateSettings } from "../hooks";
import {
  catalogShareMessage,
  catalogUrl,
  centsToInput,
  insertPlaceholder,
  localeForCurrency,
  previewTemplate,
  type SettingsErrors,
  type SettingsForm,
  suggestSlug,
  TEMPLATE_PLACEHOLDERS,
  validateSettingsForm,
} from "../logic";

const textareaClass =
  "w-full rounded-xl border border-neutral-300 bg-white p-3 text-base leading-snug outline-none focus:ring-2 focus:ring-pink-500";

function toForm(s: StoreSettings): SettingsForm {
  return {
    storeName: s.storeName,
    currency: s.currency,
    locale: s.locale,
    defaultDeliveryFee: centsToInput(s.defaultDeliveryFee),
    reservationDays: s.reservationDays,
    whatsappTemplate: s.whatsappTemplate,
    paymentInfo: s.paymentInfo,
    catalogEnabled: s.catalogEnabled,
    slug: s.slug ?? "",
    whatsappPhone: s.whatsappPhone ?? "",
  };
}

export function SettingsPage() {
  const navigate = useNavigate();
  const settings = useSettings();
  const [formKey, setFormKey] = useState(0);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-center gap-1">
        <IconButton label="Volver" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} aria-hidden />
        </IconButton>
        <h1 className="text-xl font-bold">Ajustes</h1>
      </div>
      {settings.data ? (
        // Se remonta tras reiniciar la demo para volver a leer los valores.
        <SettingsFormView
          key={formKey}
          initial={settings.data}
          onReset={() => setFormKey((k) => k + 1)}
        />
      ) : (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
    </section>
  );
}

function SettingsFormView({
  initial,
  onReset,
}: {
  initial: StoreSettings;
  onReset: () => void;
}) {
  const toast = useToast();
  const update = useUpdateSettings();
  const reset = useResetDemoData();
  const [form, setForm] = useState<SettingsForm>(() => toForm(initial));
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [confirmReset, setConfirmReset] = useState(false);
  const [importKind, setImportKind] = useState<ImportKind | null>(null);
  const templateRef = useRef<HTMLTextAreaElement>(null);

  const set = <K extends keyof SettingsForm>(
    key: K,
    value: SettingsForm[K],
  ) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(initial));

  const save = async () => {
    const result = validateSettingsForm(form);
    if (!result.ok) {
      setErrors(result.errors);
      toast.show("Revisa los campos marcados");
      return;
    }
    try {
      await update.mutateAsync(result.value);
      toast.show("Ajustes guardados");
    } catch {
      toast.show("No se pudieron guardar los ajustes");
    }
  };

  const addPlaceholder = (key: string) => {
    const el = templateRef.current;
    const start = el?.selectionStart ?? form.whatsappTemplate.length;
    const end = el?.selectionEnd ?? start;
    const next = insertPlaceholder(form.whatsappTemplate, key, start, end);
    set("whatsappTemplate", next.text);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const doReset = async () => {
    try {
      await reset.mutateAsync();
      setConfirmReset(false);
      onReset();
      toast.show("Datos de demo restablecidos");
    } catch {
      toast.show("No se pudo reiniciar la demo");
    }
  };

  const savedSlug = initial.slug;
  const publicUrl =
    initial.catalogEnabled && savedSlug
      ? catalogUrl(window.location.origin, savedSlug)
      : null;

  const copyLink = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.show("Link copiado");
    } catch {
      toast.show("No se pudo copiar. Mantén presionado el link para copiarlo.");
    }
  };

  const shareLink = async () => {
    if (!publicUrl) return;
    const text = catalogShareMessage(initial.storeName, publicUrl);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text });
      } catch {
        // La persona cerró la hoja de compartir: no es un error.
      }
      return;
    }
    window.open(buildWhatsAppUrl(text), "_blank", "noopener");
  };

  const currencyLocale = localeForCurrency(form.currency) ?? form.locale;

  return (
    <>
      <Section title="Tienda">
        <Input
          label="Nombre de la tienda"
          value={form.storeName}
          onChange={(e) => set("storeName", e.target.value)}
          error={errors.storeName}
          autoComplete="off"
        />
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-neutral-700">Moneda</span>
          <div className="flex flex-wrap gap-2">
            {CURRENCY_OPTIONS.map((c) => (
              <Chip
                key={c.code}
                selected={form.currency === c.code}
                onClick={() => setForm((f) => ({ ...f, currency: c.code }))}
              >
                {c.label}
              </Chip>
            ))}
          </div>
          <p className="text-sm text-neutral-600">
            Cambia solo el formato de los montos; no convierte los precios ya
            cargados.
          </p>
        </div>
      </Section>

      <Section title="Ventas">
        <Input
          label={`Delivery por defecto (${form.currency})`}
          inputMode="decimal"
          value={form.defaultDeliveryFee}
          onChange={(e) => set("defaultDeliveryFee", e.target.value)}
          error={errors.defaultDeliveryFee}
          placeholder="0"
        />
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-neutral-700">
              Días de apartado
            </p>
            {errors.reservationDays && (
              <p className="text-sm text-red-700">{errors.reservationDays}</p>
            )}
          </div>
          <Stepper
            label="Días de apartado"
            value={form.reservationDays}
            min={MIN_RESERVATION_DAYS}
            max={MAX_RESERVATION_DAYS}
            onChange={(v) => set("reservationDays", v)}
          />
        </div>
      </Section>

      <Section title="Mensaje de WhatsApp">
        <label
          htmlFor="settings-template"
          className="text-sm font-medium text-neutral-700"
        >
          Plantilla de cotización
        </label>
        <textarea
          id="settings-template"
          ref={templateRef}
          rows={7}
          value={form.whatsappTemplate}
          onChange={(e) => set("whatsappTemplate", e.target.value)}
          className={textareaClass}
        />
        <div
          className="flex flex-wrap gap-2"
          role="toolbar"
          aria-label="Insertar marcador"
        >
          {TEMPLATE_PLACEHOLDERS.map((p) => (
            <button
              key={p.key}
              type="button"
              title={p.hint}
              aria-label={`Insertar ${p.hint}`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-neutral-300 bg-white px-3 font-mono text-xs text-neutral-800 active:bg-neutral-100"
              onClick={() => addPlaceholder(p.key)}
            >
              {`{${p.key}}`}
            </button>
          ))}
        </div>
        {form.whatsappTemplate !== DEFAULT_WHATSAPP_TEMPLATE && (
          <Button
            variant="ghost"
            className="self-start"
            onClick={() => set("whatsappTemplate", DEFAULT_WHATSAPP_TEMPLATE)}
          >
            Restaurar plantilla por defecto
          </Button>
        )}
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium text-neutral-700">
            Vista previa
          </span>
          <pre
            data-testid="template-preview"
            className="whitespace-pre-wrap break-words rounded-xl bg-green-50 p-3 font-sans text-sm leading-snug text-neutral-900"
          >
            {previewTemplate({ ...form, locale: currencyLocale })}
          </pre>
        </div>
      </Section>

      <Section title="Datos de pago">
        <label
          htmlFor="settings-payment"
          className="text-sm font-medium text-neutral-700"
        >
          Banco, cuenta y titular
        </label>
        <textarea
          id="settings-payment"
          rows={4}
          value={form.paymentInfo}
          onChange={(e) => set("paymentInfo", e.target.value)}
          placeholder="Ej. BAC cuenta 3012-4455-66 a nombre de Casa Urbana"
          className={textareaClass}
        />
        <p className="text-sm text-neutral-600">
          Se incluyen en las cotizaciones (marcador {"{pago}"}), en los
          apartados con saldo y en los recordatorios de pago.
        </p>
      </Section>

      <Section title="Catálogo público">
        <label className="flex min-h-11 items-center justify-between gap-3">
          <span className="text-sm font-medium text-neutral-700">
            Mostrar mi catálogo a clientes con un link
          </span>
          <input
            type="checkbox"
            checked={form.catalogEnabled}
            onChange={(e) => {
              const on = e.target.checked;
              setForm((f) => ({
                ...f,
                catalogEnabled: on,
                slug: on && f.slug === "" ? suggestSlug(f.storeName) : f.slug,
              }));
              setErrors((er) => ({ ...er, slug: undefined }));
            }}
            className="size-6 shrink-0 accent-pink-600"
          />
        </label>
        <Input
          label="Link de tu catálogo"
          value={form.slug}
          onChange={(e) => set("slug", e.target.value.toLowerCase())}
          error={errors.slug}
          hint={`${window.location.host}/c/${form.slug || "tu-tienda"}`}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
        />
        <Input
          label="WhatsApp de la tienda"
          inputMode="tel"
          value={form.whatsappPhone}
          onChange={(e) => set("whatsappPhone", e.target.value)}
          error={errors.whatsappPhone}
          hint="Para que el cliente te avise por WhatsApp al enviar su pedido."
          placeholder="+505 8888 0000"
        />
        {publicUrl ? (
          <div className="flex flex-col gap-2">
            <p className="break-all rounded-xl bg-neutral-100 p-3 text-sm">
              {publicUrl}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={copyLink}>
                <Copy size={18} aria-hidden /> Copiar link
              </Button>
              <Button variant="secondary" onClick={shareLink}>
                <Share2 size={18} aria-hidden /> Compartir
              </Button>
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 text-sm font-semibold text-neutral-900 active:bg-neutral-100"
              >
                <ExternalLink size={18} aria-hidden /> Abrir
              </a>
            </div>
            {dirty && (
              <p className="text-sm text-neutral-600">
                Guarda los cambios para que el link refleje lo último.
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-neutral-600">
            Activa el catálogo y guarda para obtener tu link.
          </p>
        )}
      </Section>

      <Section title="Importar desde CSV">
        <p className="text-sm text-neutral-600">
          Carga tu catálogo y tus clientes desde una hoja de cálculo. Las filas
          repetidas se omiten.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setImportKind("catalog")}>
            Importar catálogo
          </Button>
          <Button
            variant="secondary"
            onClick={() => setImportKind("customers")}
          >
            Importar clientes
          </Button>
        </div>
      </Section>

      <Section title="Datos de demo">
        <p className="text-sm text-neutral-600">
          Los cambios se guardan en este dispositivo. Reiniciar borra todo lo
          que hayas hecho y vuelve a los datos de ejemplo.
        </p>
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => setConfirmReset(true)}
        >
          Reiniciar demo
        </Button>
      </Section>

      <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 -mx-4 border-t border-neutral-200 bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        <Button fullWidth disabled={!dirty || update.isPending} onClick={save}>
          {update.isPending ? "Guardando…" : "Guardar cambios"}
        </Button>
      </div>

      {importKind && (
        <CsvImport
          key={importKind}
          kind={importKind}
          open
          onClose={() => setImportKind(null)}
        />
      )}

      <BottomSheet
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="¿Reiniciar la demo?"
      >
        <div className="flex flex-col gap-3">
          <p className="text-neutral-700">
            Se borrarán tus cambios (pedidos, clientes, productos y ajustes) y
            volverán los datos de ejemplo.
          </p>
          <Button
            variant="danger"
            fullWidth
            disabled={reset.isPending}
            onClick={doReset}
          >
            {reset.isPending ? "Reiniciando…" : "Sí, reiniciar"}
          </Button>
          <Button
            variant="secondary"
            fullWidth
            onClick={() => setConfirmReset(false)}
          >
            Cancelar
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}
