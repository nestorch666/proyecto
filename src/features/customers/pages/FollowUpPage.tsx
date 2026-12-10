import { useState } from "react";
import { Link } from "react-router";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { EmptyState } from "../../../components/ui/EmptyState";
import { Skeleton } from "../../../components/ui/Skeleton";
import {
  buildInactiveMessage,
  buildQuoteFollowUpMessage,
} from "../../../lib/whatsapp";
import { useSettings } from "../../settings/hooks";
import { FollowUpRow } from "../components/FollowUpRow";
import { useFollowUp } from "../hooks";
import { INACTIVE_DAYS, STALE_QUOTE_DAYS } from "../logic";

type Tab = "stale" | "inactive";

export function FollowUpPage() {
  const { data, isLoading, isError } = useFollowUp();
  const settings = useSettings();
  const [tab, setTab] = useState<Tab>("stale");
  const storeName = settings.data?.storeName ?? "nuestra tienda";

  const list = tab === "stale" ? data?.stale : data?.inactive;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Seguimiento</h1>
      <div className="flex gap-2">
        <Chip selected={tab === "stale"} onClick={() => setTab("stale")}>
          Sin cerrar ({data?.stale.length ?? 0})
        </Chip>
        <Chip selected={tab === "inactive"} onClick={() => setTab("inactive")}>
          Inactivas ({data?.inactive.length ?? 0})
        </Chip>
      </div>
      <p className="text-sm text-neutral-700">
        {tab === "stale"
          ? `Preguntaron o recibieron cotización hace ${STALE_QUOTE_DAYS} días o más y no han cerrado.`
          : `Compraron antes y llevan ${INACTIVE_DAYS} días o más sin comprar.`}
      </p>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : isError || !list ? (
        <EmptyState
          title="No pudimos cargar el seguimiento"
          description="Revisa tu conexión e intenta de nuevo."
        />
      ) : list.length === 0 ? (
        <EmptyState
          title={
            tab === "stale" ? "Nadie por seguir" : "Ninguna clienta inactiva"
          }
          description="Todo al día."
          action={
            <Link to="/">
              <Button variant="secondary">Volver al inicio</Button>
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((person) => (
            <FollowUpRow
              key={person.key}
              person={person}
              caption={tab === "stale" ? "Último movimiento" : "Última compra"}
              message={
                tab === "stale"
                  ? buildQuoteFollowUpMessage({
                      storeName,
                      customerName: person.name,
                    })
                  : buildInactiveMessage({
                      storeName,
                      customerName: person.name,
                    })
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}
