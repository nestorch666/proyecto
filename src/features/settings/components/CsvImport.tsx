import { Download, FileUp } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { BottomSheet } from "../../../components/ui/BottomSheet";
import { Button } from "../../../components/ui/Button";
import { useProducts } from "../../catalog/hooks";
import { useCustomers } from "../../customers/hooks";
import { useImportCatalog, useImportCustomers } from "../hooks";
import {
  CATALOG_TEMPLATE_CSV,
  CUSTOMERS_TEMPLATE_CSV,
  decodeCsvBytes,
  type ImportIssue,
  parseCsv,
  planCatalogImport,
  planCustomersImport,
} from "../logic";

export type ImportKind = "catalog" | "customers";

const COPY = {
  catalog: {
    title: "Importar catálogo",
    help: "Una fila por variante (talla y color). Las filas con el mismo producto se agrupan.",
    template: { name: "plantilla-catalogo.csv", content: CATALOG_TEMPLATE_CSV },
  },
  customers: {
    title: "Importar clientes",
    help: "Una fila por cliente. El teléfono se normaliza y no se repite.",
    template: {
      name: "plantilla-clientes.csv",
      content: CUSTOMERS_TEMPLATE_CSV,
    },
  },
} as const;

/** Descarga con BOM UTF-8 para que Excel respete los acentos. */
function downloadTemplate(name: string, content: string) {
  const blob = new Blob([`﻿${content}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

type Preview = {
  fileName: string;
  fileError?: string;
  totalRows: number;
  /** Filas que se importarán. */
  ready: number;
  errors: ImportIssue[];
  duplicates: ImportIssue[];
  detail: string;
  run: () => Promise<string>;
};

export function CsvImport({
  kind,
  open,
  onClose,
}: {
  kind: ImportKind;
  open: boolean;
  onClose: () => void;
}) {
  const copy = COPY[kind];
  const inputId = useId();
  const products = useProducts();
  const customers = useCustomers();
  const importCatalog = useImportCatalog();
  const importCustomers = useImportCustomers();
  const [rows, setRows] = useState<{ name: string; data: string[][] } | null>(
    null,
  );
  const [done, setDone] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loading = kind === "catalog" ? products.isPending : customers.isPending;

  const preview = useMemo<Preview | null>(() => {
    if (!rows) return null;
    if (kind === "catalog") {
      const plan = planCatalogImport(rows.data, products.data ?? []);
      return {
        fileName: rows.name,
        fileError: plan.fileError,
        totalRows: plan.totalRows,
        ready: plan.variants.length,
        errors: plan.errors,
        duplicates: plan.duplicates,
        detail: `${plan.products.length} productos nuevos · ${plan.variants.length - plan.addedToExisting} variantes en ellos · ${plan.addedToExisting} variantes en productos que ya tenías`,
        run: async () => {
          const r = await importCatalog.mutateAsync(plan);
          return `Se crearon ${r.products} productos y ${r.variants} variantes.`;
        },
      };
    }
    const plan = planCustomersImport(rows.data, customers.data ?? []);
    return {
      fileName: rows.name,
      fileError: plan.fileError,
      totalRows: plan.totalRows,
      ready: plan.customers.length,
      errors: plan.errors,
      duplicates: plan.duplicates,
      detail: `${plan.customers.length} clientes nuevos`,
      run: async () => {
        const r = await importCustomers.mutateAsync(plan.customers);
        return `Se crearon ${r.created} clientes.`;
      },
    };
  }, [
    rows,
    kind,
    products.data,
    customers.data,
    importCatalog,
    importCustomers,
  ]);

  const close = () => {
    setRows(null);
    setDone(null);
    setFailed(null);
    onClose();
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setFailed(null);
    setDone(null);
    try {
      const text = decodeCsvBytes(await file.arrayBuffer());
      setRows({ name: file.name, data: parseCsv(text) });
    } catch {
      setFailed("No se pudo leer el archivo.");
    }
  };

  const run = async () => {
    if (!preview) return;
    setBusy(true);
    setFailed(null);
    try {
      const message = await preview.run();
      const skipped = preview.errors.length + preview.duplicates.length;
      setDone(
        skipped > 0
          ? `${message} Se omitieron ${skipped} filas (${preview.errors.length} con error, ${preview.duplicates.length} repetidas).`
          : message,
      );
      setRows(null);
    } catch {
      setFailed(
        "No se importó nada: ocurrió un error y se canceló todo el archivo. Intenta de nuevo.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={close} title={copy.title}>
      <div className="flex flex-col gap-4">
        {done ? (
          <>
            <p
              role="status"
              className="rounded-xl bg-green-50 p-3 text-neutral-900"
            >
              {done}
            </p>
            <Button fullWidth onClick={close}>
              Listo
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-neutral-700">{copy.help}</p>
            <Button
              variant="secondary"
              className="self-start"
              onClick={() =>
                downloadTemplate(copy.template.name, copy.template.content)
              }
            >
              <Download size={18} aria-hidden /> Descargar plantilla
            </Button>
            <div>
              <label
                htmlFor={inputId}
                className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-pink-300 px-5 text-base font-semibold text-pink-700 active:bg-pink-50"
              >
                <FileUp size={18} aria-hidden />
                {preview ? "Elegir otro archivo" : "Elegir archivo CSV"}
              </label>
              <input
                id={inputId}
                type="file"
                accept=".csv,text/csv,text/plain"
                className="sr-only"
                onChange={(e) => {
                  void pick(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
            {failed && (
              <p
                role="alert"
                className="rounded-xl bg-red-50 p-3 text-sm text-red-800"
              >
                {failed}
              </p>
            )}
            {preview?.fileError && (
              <p
                role="alert"
                className="rounded-xl bg-red-50 p-3 text-sm text-red-800"
              >
                {preview.fileError}
              </p>
            )}
            {preview && !preview.fileError && <PreviewView preview={preview} />}
            {preview && !preview.fileError && (
              <div className="sticky bottom-0 -mx-4 border-t border-neutral-200 bg-white px-4 py-3">
                <Button
                  fullWidth
                  disabled={preview.ready === 0 || busy || loading}
                  onClick={run}
                >
                  {busy
                    ? "Importando…"
                    : preview.ready === 0
                      ? "No hay filas para importar"
                      : `Importar ${preview.ready} ${preview.ready === 1 ? "fila" : "filas"}`}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  );
}

function PreviewView({ preview }: { preview: Preview }) {
  return (
    <div className="flex flex-col gap-3" data-testid="import-preview">
      <p className="text-sm text-neutral-600">
        {preview.fileName} · {preview.totalRows} filas leídas
      </p>
      <dl className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Listas" value={preview.ready} tone="ok" />
        <Stat label="Con error" value={preview.errors.length} tone="error" />
        <Stat label="Repetidas" value={preview.duplicates.length} tone="warn" />
      </dl>
      <p className="text-sm text-neutral-700">{preview.detail}</p>
      <IssueList title="Filas con error (se omiten)" issues={preview.errors} />
      <IssueList
        title="Filas repetidas (se omiten)"
        issues={preview.duplicates}
      />
      <p className="text-sm text-neutral-600">
        La importación es de todo o nada: si algo falla, no se guarda ninguna
        fila.
      </p>
    </div>
  );
}

const TONES = {
  ok: "bg-green-50 text-green-900",
  error: "bg-red-50 text-red-900",
  warn: "bg-amber-50 text-amber-900",
} as const;

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: keyof typeof TONES;
}) {
  return (
    <div className={`rounded-xl p-2 ${TONES[tone]}`}>
      <dd className="text-xl font-bold">{value}</dd>
      <dt className="text-xs">{label}</dt>
    </div>
  );
}

const SHOWN = 30;

function IssueList({
  title,
  issues,
}: {
  title: string;
  issues: ImportIssue[];
}) {
  if (issues.length === 0) return null;
  return (
    <section>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-1 flex flex-col gap-1 text-sm text-neutral-800">
        {issues.slice(0, SHOWN).map((i) => (
          <li key={`${i.row}-${i.message}`}>
            <span className="font-semibold">Fila {i.row}:</span> {i.message}
          </li>
        ))}
      </ul>
      {issues.length > SHOWN && (
        <p className="mt-1 text-sm text-neutral-600">
          y {issues.length - SHOWN} más…
        </p>
      )}
    </section>
  );
}
