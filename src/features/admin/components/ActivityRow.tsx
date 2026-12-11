import { History, Settings, Shirt, Users } from "lucide-react";
import type { ActivityEntry } from "../../../domain/staff";
import {
  type ActivityView,
  actorLabel,
  describeActivity,
} from "../../staff/logic";

const GROUP_ICON: Record<ActivityView["group"], typeof Shirt> = {
  catalog: Shirt,
  settings: Settings,
  staff: Users,
  other: History,
};

/** Una entrada del historial: qué pasó, detalle, quién y a qué hora. */
export function ActivityRow({
  entry,
  money,
  myEmail,
}: {
  entry: ActivityEntry;
  money: (cents: number) => string;
  myEmail?: string;
}) {
  const view = describeActivity(entry, money);
  const Icon = GROUP_ICON[view.group];
  const time = new Intl.DateTimeFormat("es", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(entry.createdAt));
  return (
    <li className="flex gap-3 rounded-xl border border-neutral-200 p-3">
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-700"
      >
        <Icon size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium">{view.title}</p>
        {view.detail && (
          <p className="break-words text-sm text-neutral-700">{view.detail}</p>
        )}
        <p className="mt-0.5 truncate text-xs text-neutral-600">
          {actorLabel(entry, myEmail)} · {time}
        </p>
      </div>
    </li>
  );
}
