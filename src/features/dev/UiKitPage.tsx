import { Inbox, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { BottomSheet } from "../../components/ui/BottomSheet";
import { Button } from "../../components/ui/Button";
import { Chip } from "../../components/ui/Chip";
import { EmptyState } from "../../components/ui/EmptyState";
import { IconButton } from "../../components/ui/IconButton";
import { Input } from "../../components/ui/Input";
import { Money } from "../../components/ui/Money";
import { SearchInput } from "../../components/ui/SearchInput";
import { Skeleton } from "../../components/ui/Skeleton";
import { Stepper } from "../../components/ui/Stepper";
import { useToast } from "../../components/ui/toastContext";
import { CustomerSheet } from "../customers/components/CustomerSheet";

const FILLER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-bold uppercase text-neutral-500">{title}</h2>
      {children}
    </section>
  );
}

export function UiKitPage() {
  const [sheet, setSheet] = useState(false);
  const [customerSheet, setCustomerSheet] = useState(false);
  const [q, setQ] = useState("");
  const [qty, setQty] = useState(1);
  const [size, setSize] = useState("M");
  const toast = useToast();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-bold">Kit de UI</h1>
      <Block title="Button">
        <div className="flex flex-wrap gap-2">
          <Button>Principal</Button>
          <Button variant="secondary">Secundario</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Eliminar</Button>
          <Button disabled>Deshabilitado</Button>
        </div>
        <Button fullWidth onClick={() => toast.show("Guardado")}>
          Mostrar toast
        </Button>
      </Block>
      <Block title="IconButton">
        <IconButton label="Eliminar">
          <Trash2 size={22} aria-hidden />
        </IconButton>
      </Block>
      <Block title="Input / SearchInput">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar producto…" />
        <Input label="Nombre" placeholder="Ej. Blusa lino" />
        <Input
          label="Teléfono"
          inputMode="tel"
          error="Teléfono inválido"
          defaultValue="12"
        />
      </Block>
      <Block title="Chip">
        <div className="flex flex-wrap gap-2">
          {["S", "M", "L"].map((s) => (
            <Chip key={s} selected={size === s} onClick={() => setSize(s)}>
              {s}
            </Chip>
          ))}
          <Chip struck>XL</Chip>
        </div>
      </Block>
      <Block title="Badge / Money">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Neutro</Badge>
          <Badge tone="success">Entregado</Badge>
          <Badge tone="warning">Apartado</Badge>
          <Badge tone="danger">Agotado</Badge>
          <Badge tone="info">Cotizado</Badge>
          <Money cents={1234550} className="font-bold" />
        </div>
      </Block>
      <Block title="Stepper">
        <Stepper value={qty} onChange={setQty} min={0} max={20} />
      </Block>
      <Block title="Skeleton">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </Block>
      <Block title="EmptyState">
        <EmptyState
          icon={<Inbox size={40} />}
          title="Sin resultados"
          description="Prueba con otra búsqueda."
          action={<Button variant="secondary">Limpiar filtros</Button>}
        />
      </Block>
      <Block title="BottomSheet">
        <Button onClick={() => setSheet(true)}>Abrir sheet</Button>
        <Button variant="secondary" onClick={() => setCustomerSheet(true)}>
          Nuevo cliente
        </Button>
      </Block>
      <CustomerSheet
        open={customerSheet}
        onClose={() => setCustomerSheet(false)}
        onOpenExisting={() => undefined}
      />
      <BottomSheet open={sheet} onClose={() => setSheet(false)} title="Ejemplo">
        <div className="flex flex-col gap-3">
          <Input label="Nota" />
          {FILLER.map((n) => (
            <p key={n} className="text-neutral-600">
              Contenido de relleno {n}
            </p>
          ))}
          <Button fullWidth onClick={() => setSheet(false)}>
            Listo
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}
