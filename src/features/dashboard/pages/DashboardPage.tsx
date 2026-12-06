import { MessageCircleQuestion, Plus, Settings, UserPlus } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Link } from "react-router";
import { Badge } from "../../../components/ui/Badge";
import { Button } from "../../../components/ui/Button";
import { Chip } from "../../../components/ui/Chip";
import { EmptyState } from "../../../components/ui/EmptyState";
import { IconButton } from "../../../components/ui/IconButton";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useToast } from "../../../components/ui/toastContext";
import { formatMoney } from "../../../domain/money";
import { CustomerSheet } from "../../customers/components/CustomerSheet";
import { useCustomers } from "../../customers/hooks";
import { QuickInquirySheet } from "../../orders/components/QuickInquirySheet";
import { dueState } from "../../orders/logic";
import { orderPath } from "../../orders/paths";
import { useResetDemoData, useSettings } from "../../settings/hooks";
import { KpiCard } from "../components/KpiCard";
import { SizeBars } from "../components/SizeBars";
import { useDashboard } from "../hooks";

type Period = "today" | "week";

export function DashboardPage() {
  const toast = useToast();
  const dashboard = useDashboard();
  const customers = useCustomers();
  const settings = useSettings();
  const reset = useResetDemoData();
  const [period, setPeriod] = useState<Period>("week");
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);

  // `formatMoney` no tolera `undefined` (los ajustes pueden no haber cargado aún).
  const money = (cents: number) =>
    formatMoney(cents, {
      ...(settings.data?.currency && { currency: settings.data.currency }),
      ...(settings.data?.locale && { locale: settings.data.locale }),
    });
  const names = useMemo(
    () => new Map((customers.data ?? []).map((c) => [c.id, c.name])),
    [customers.data],
  );
  const m = dashboard.data;
  const overdue = m?.dueSoon.filter((o) => o.days < 0).length ?? 0;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Inicio</h1>
        <IconButton
          label="Ajustes"
          onClick={() => toast.show("Ajustes estará disponible pronto")}
        >
          <Settings size={22} aria-hidden />
        </IconButton>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <QuickAction to="/cotizar" icon={<Plus size={22} aria-hidden />}>
          Cotizar
        </QuickAction>
        <QuickAction
          onClick={() => setInquiryOpen(true)}
          icon={<MessageCircleQuestion size={22} aria-hidden />}
        >
          Registrar consulta
        </QuickAction>
        <QuickAction
          onClick={() => setCustomerOpen(true)}
          icon={<UserPlus size={22} aria-hidden />}
        >
          Nuevo cliente
        </QuickAction>
      </div>

      {dashboard.isError ? (
        <EmptyState
          title="No pudimos cargar el panel"
          description="Revisa tu conexión e intenta de nuevo."
          action={
            <Button variant="secondary" onClick={() => dashboard.refetch()}>
              Reintentar
            </Button>
          }
        />
      ) : !m ? (
        <DashboardSkeleton />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <KpiCard
              label="Ventas de hoy"
              value={money(m.salesToday.amount)}
              hint={countLabel(m.salesToday.count, "venta", "ventas")}
              to="/pedidos?estado=entregado"
            />
            <KpiCard
              label="En apartados"
              value={money(m.reservedAmount)}
              hint={countLabel(m.reservedCount, "pedido", "pedidos")}
              to="/pedidos?estado=apartado"
            />
            <KpiCard
              label="Por cobrar"
              value={money(m.receivable)}
              hint="Saldo de apartados"
              to="/pedidos?estado=apartado"
            />
            <KpiCard
              label="Por vencer"
              value={m.dueSoon.length}
              hint={overdue > 0 ? `${overdue} vencido(s)` : "En 2 días o menos"}
              to="/pedidos?estado=apartado"
              tone={overdue > 0 ? "danger" : "default"}
            />
          </div>

          <Block
            title="Tallas más consultadas"
            action={
              <div className="flex gap-1">
                <Chip
                  selected={period === "today"}
                  onClick={() => setPeriod("today")}
                >
                  Hoy
                </Chip>
                <Chip
                  selected={period === "week"}
                  onClick={() => setPeriod("week")}
                >
                  7 días
                </Chip>
              </div>
            }
          >
            {m.topSizes[period].length === 0 ? (
              <p className="text-sm text-neutral-600">
                {period === "today"
                  ? "Aún no hay consultas hoy."
                  : "Sin consultas en los últimos 7 días."}
              </p>
            ) : (
              <SizeBars sizes={m.topSizes[period]} />
            )}
          </Block>

          <Block title="Apartados por vencer">
            {m.dueSoon.length === 0 ? (
              <p className="text-sm text-neutral-600">
                Nada por vencer. Todo al día.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {m.dueSoon.map((o) => {
                  const due = dueState(o.dueDate);
                  return (
                    <li key={o.orderId}>
                      <Link
                        to={orderPath(o.orderId)}
                        className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-neutral-200 p-3 active:bg-neutral-50"
                      >
                        <span className="min-w-0">
                          <span className="block font-semibold">
                            {o.number}
                            <span className="font-normal text-neutral-700">
                              {" · "}
                              {(o.customerId && names.get(o.customerId)) ||
                                "Sin cliente"}
                            </span>
                          </span>
                          <span className="block text-sm text-neutral-700">
                            Saldo {money(o.balance)}
                          </span>
                        </span>
                        {due && <Badge tone={due.tone}>{due.label}</Badge>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Block>

          <Block title="Stock bajo">
            {m.lowStock.length === 0 ? (
              <p className="text-sm text-neutral-600">
                Todo con stock suficiente.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {m.lowStock.map((v) => (
                  <li key={v.variantId}>
                    <Link
                      to={`/catalogo/${v.productId}`}
                      className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-neutral-200 p-3 active:bg-neutral-50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {v.productName}
                        </span>
                        <span className="block text-sm text-neutral-700">
                          {v.color} · talla {v.size}
                        </span>
                      </span>
                      <Badge tone={v.stock === 0 ? "danger" : "warning"}>
                        {v.stock === 0 ? "Agotada" : `Queda ${v.stock}`}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Block>
        </>
      )}

      {/* Temporal: pasa a Ajustes en 7.1. */}
      <Button
        variant="ghost"
        className="self-center text-sm"
        disabled={reset.isPending}
        onClick={() => reset.mutate()}
      >
        Restablecer datos de demo
      </Button>

      <QuickInquirySheet
        open={inquiryOpen}
        onClose={() => setInquiryOpen(false)}
      />
      <CustomerSheet
        open={customerOpen}
        onClose={() => setCustomerOpen(false)}
        onSaved={(c) => toast.show(`Cliente ${c.name} guardado`)}
      />
    </section>
  );
}

const countLabel = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

function Block({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const quickClass =
  "flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border border-pink-200 bg-pink-50 px-1 text-center text-xs font-semibold leading-tight text-pink-800 active:bg-pink-100";

function QuickAction({
  to,
  onClick,
  icon,
  children,
}: {
  to?: string;
  onClick?: () => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  if (to) {
    return (
      <Link to={to} className={quickClass}>
        {icon}
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={quickClass}>
      {icon}
      {children}
    </button>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="grid grid-cols-2 gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
