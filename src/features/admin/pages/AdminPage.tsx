import {
  ArrowLeft,
  ExternalLink,
  History,
  Plus,
  Settings,
  Tags,
  Upload,
  UserCog,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { IconButton } from "../../../components/ui/IconButton";
import { Skeleton } from "../../../components/ui/Skeleton";
import { MEMBER_ROLE_LABELS } from "../../../domain/labels";
import { formatMoney } from "../../../domain/money";
import { useActiveStore } from "../../auth/activeStore";
import { useProducts } from "../../catalog/hooks";
import { KpiCard } from "../../dashboard/components/KpiCard";
import { useDashboard } from "../../dashboard/hooks";
import { CsvImport } from "../../settings/components/CsvImport";
import { useSettings } from "../../settings/hooks";
import {
  useActivityFeed,
  usePermissions,
  useStaffMembers,
} from "../../staff/hooks";
import { ActivityRow } from "../components/ActivityRow";
import { catalogStats } from "../logic";

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * Panel de administración (11.4): resumen del catálogo, ventas y accesos a las pantallas
 * de siempre. No duplica módulos: cada tarjeta lleva a la pantalla existente ya filtrada.
 * Lo ven owner y catalog_manager; lo exclusivo de la dueña se muestra solo a ella.
 */
export function AdminPage() {
  const navigate = useNavigate();
  const store = useActiveStore();
  const perms = usePermissions();
  const products = useProducts();
  const dashboard = useDashboard();
  const settings = useSettings();
  const [importOpen, setImportOpen] = useState(false);

  const money = (cents: number) =>
    formatMoney(cents, {
      ...(settings.data?.currency && { currency: settings.data.currency }),
      ...(settings.data?.locale && { locale: settings.data.locale }),
    });
  const stats = products.data ? catalogStats(products.data) : null;
  const m = dashboard.data;
  const isOwner = perms.can("settings.manage");
  const canStaff = perms.can("staff.manage");
  const recent = useActivityFeed({}, perms.can("activity.view"));
  const members = useStaffMembers(canStaff);
  const myEmail = members.data?.find((x) => x.isMe)?.email ?? undefined;
  const active = members.data?.filter((x) => x.status === "active").length;
  const publicUrl =
    settings.data?.catalogEnabled && settings.data.slug
      ? `${window.location.origin}/c/${settings.data.slug}`
      : null;

  return (
    <section className="flex flex-col gap-6 pb-4">
      <div className="flex items-center gap-1">
        <IconButton label="Volver" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} aria-hidden />
        </IconButton>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold">Administración</h1>
          <p className="truncate text-sm text-neutral-600">
            {store.storeName}
            {perms.role && ` · ${MEMBER_ROLE_LABELS[perms.role]}`}
          </p>
        </div>
      </div>

      <Block title="Catálogo">
        {!stats ? (
          <div className="grid grid-cols-2 gap-2" aria-busy="true">
            {["a", "b", "c", "d"].map((k) => (
              <Skeleton key={k} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <KpiCard
              label="Publicadas"
              value={stats.active}
              hint={`${stats.units} unidades en total`}
              to="/catalogo"
            />
            <KpiCard
              label="Ocultas"
              value={stats.hidden}
              hint="No se ofrecen a clientes"
              to="/catalogo?estado=hidden"
            />
            <KpiCard
              label="Sin foto"
              value={stats.noPhoto}
              hint="Publicadas sin foto"
              to="/catalogo?estado=no_photo"
              tone={stats.noPhoto > 0 ? "danger" : "default"}
            />
            <KpiCard
              label="Agotadas"
              value={stats.out}
              hint="Publicadas sin stock"
              to="/catalogo?estado=out"
              tone={stats.out > 0 ? "danger" : "default"}
            />
            <KpiCard
              label="Stock bajo"
              value={stats.low}
              hint="De 1 a 3 unidades"
              to="/catalogo?estado=low"
            />
            <KpiCard
              label="Total de prendas"
              value={stats.total}
              hint="Publicadas y ocultas"
              to="/admin/categorias"
            />
          </div>
        )}
        <div className="grid grid-cols-1 gap-2">
          <Action to="/catalogo/nuevo" icon={<Plus size={20} aria-hidden />}>
            Nueva prenda
          </Action>
          <Action to="/admin/categorias" icon={<Tags size={20} aria-hidden />}>
            Categorías, tallas y colores
          </Action>
          <Action
            onClick={() => setImportOpen(true)}
            icon={<Upload size={20} aria-hidden />}
          >
            Importar catálogo (CSV)
          </Action>
        </div>
      </Block>

      <Block title="Ventas">
        {!m ? (
          <Skeleton className="h-24 w-full rounded-xl" />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <KpiCard
              label="Ventas de hoy"
              value={money(m.salesToday.amount)}
              hint={plural(m.salesToday.count, "venta", "ventas")}
              to="/pedidos?estado=entregado"
            />
            <KpiCard
              label="En apartados"
              value={money(m.reservedAmount)}
              hint={plural(m.reservedCount, "pedido", "pedidos")}
              to="/pedidos?estado=apartado"
            />
            <KpiCard
              label="Por cobrar"
              value={money(m.receivable)}
              hint="Saldo de apartados"
              to="/pedidos?estado=apartado"
            />
            <KpiCard
              label="Tallas por reponer"
              value={m.lowStock.length}
              hint="Talla y color con 2 o menos"
              to="/"
            />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Action to="/pedidos">Pedidos</Action>
          <Action to="/clientes">Clientes</Action>
        </div>
      </Block>

      {isOwner && (
        <Block title="Catálogo público">
          <div className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">Estado</span>
              <Badge tone={publicUrl ? "success" : "neutral"}>
                {publicUrl ? "Activo" : "Apagado"}
              </Badge>
            </div>
            {publicUrl ? (
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 items-center gap-2 break-all text-sm font-medium text-pink-700"
              >
                <ExternalLink size={16} aria-hidden className="shrink-0" />
                {publicUrl}
              </a>
            ) : (
              <p className="text-sm text-neutral-600">
                Actívalo en Ajustes para compartir tu catálogo.
              </p>
            )}
          </div>
          <Action to="/ajustes" icon={<Settings size={20} aria-hidden />}>
            Ajustes de la tienda
          </Action>
        </Block>
      )}

      {canStaff && (
        <Block title="Personal">
          <div className="grid grid-cols-1 gap-2">
            <Action
              to="/admin/usuarios"
              icon={<UserCog size={20} aria-hidden />}
            >
              <span className="flex-1">Usuarios y permisos</span>
              {active !== undefined && (
                <span className="text-sm font-normal text-neutral-600">
                  {plural(active, "activa", "activas")}
                </span>
              )}
            </Action>
          </div>
        </Block>
      )}

      {perms.can("activity.view") && (
        <Block title="Actividad reciente">
          {recent.isPending ? (
            <Skeleton className="h-16 w-full rounded-xl" />
          ) : (recent.data?.pages[0] ?? []).length === 0 ? (
            <p className="text-sm text-neutral-600">
              Aún no hay cambios registrados.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {(recent.data?.pages[0] ?? []).slice(0, 5).map((e) => (
                <ActivityRow
                  key={e.id}
                  entry={e}
                  money={money}
                  myEmail={myEmail}
                />
              ))}
            </ul>
          )}
          <Action
            to="/admin/historial"
            icon={<History size={20} aria-hidden />}
          >
            Ver todo el historial
          </Action>
        </Block>
      )}

      {importOpen && (
        <CsvImport kind="catalog" open onClose={() => setImportOpen(false)} />
      )}
    </section>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Action({
  to,
  onClick,
  icon,
  children,
}: {
  to?: string;
  onClick?: () => void;
  icon?: ReactNode;
  children: ReactNode;
}) {
  const cls =
    "flex min-h-12 w-full items-center gap-3 rounded-xl border border-neutral-200 bg-white px-4 text-left text-sm font-semibold text-neutral-900 active:bg-neutral-50";
  if (to) {
    return (
      <Link to={to} className={cls}>
        {icon}
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cls}>
      {icon}
      {children}
    </button>
  );
}
