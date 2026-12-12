import { ArrowLeft, History } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { EmptyState } from "../../../components/ui/EmptyState";
import { IconButton } from "../../../components/ui/IconButton";
import { Skeleton } from "../../../components/ui/Skeleton";
import { formatMoney } from "../../../domain/money";
import { useSettings } from "../../settings/hooks";
import { useActivityFeed, useStaffMembers } from "../../staff/hooks";
import {
  dayLabel,
  groupByDay,
  HISTORY_FILTERS,
  type HistoryFilterId,
} from "../../staff/logic";
import { ActivityRow } from "../components/ActivityRow";

/** Historial de actividad (11.5, solo la dueña): quién hizo qué y cuándo. */
export function HistoryPage() {
  const navigate = useNavigate();
  const [filterId, setFilterId] = useState<HistoryFilterId>("all");
  const filter = HISTORY_FILTERS.find((f) => f.id === filterId);
  const feed = useActivityFeed({ groups: [...(filter?.groups ?? [])] });
  const settings = useSettings();
  const myEmail =
    useStaffMembers().data?.find((m) => m.isMe)?.email ?? undefined;
  const money = (cents: number) =>
    formatMoney(cents, {
      ...(settings.data?.currency && { currency: settings.data.currency }),
      ...(settings.data?.locale && { locale: settings.data.locale }),
    });
  const entries = useMemo(() => feed.data?.pages.flat() ?? [], [feed.data]);
  const days = useMemo(() => groupByDay(entries), [entries]);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <IconButton label="Volver" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} aria-hidden />
        </IconButton>
        <h1 className="flex-1 text-xl font-bold">Historial de actividad</h1>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {HISTORY_FILTERS.map((f) => (
          <Chip
            key={f.id}
            selected={filterId === f.id}
            onClick={() => setFilterId(f.id)}
          >
            {f.label}
          </Chip>
        ))}
      </div>

      {feed.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {["a", "b", "c", "d"].map((k) => (
            <Skeleton key={k} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : feed.isError ? (
        <EmptyState
          title="No se pudo cargar el historial"
          action={<Button onClick={() => feed.refetch()}>Reintentar</Button>}
        />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<History size={40} aria-hidden />}
          title="Sin actividad todavía"
          description="Aquí verás los cambios de catálogo, fotos, existencias, ajustes y personal, con quién los hizo."
        />
      ) : (
        <>
          {days.map(({ day, items }) => (
            <section
              key={day}
              aria-label={dayLabel(day)}
              className="flex flex-col gap-2"
            >
              <h2 className="text-sm font-semibold capitalize text-neutral-700">
                {dayLabel(day)}
              </h2>
              <ul className="flex flex-col gap-2">
                {items.map((e) => (
                  <ActivityRow
                    key={e.id}
                    entry={e}
                    money={money}
                    myEmail={myEmail}
                  />
                ))}
              </ul>
            </section>
          ))}
          {feed.hasNextPage && (
            <Button
              variant="secondary"
              fullWidth
              disabled={feed.isFetchingNextPage}
              onClick={() => feed.fetchNextPage()}
            >
              {feed.isFetchingNextPage ? "Cargando…" : "Ver más"}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
