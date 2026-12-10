import { ClipboardList, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button } from "../../../components/ui/Button";
import { EmptyState } from "../../../components/ui/EmptyState";
import { Money } from "../../../components/ui/Money";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ORDER_STATUS_LABELS } from "../../../domain/labels";
import { useCustomers } from "../../customers/hooks";
import { useSettings } from "../../settings/hooks";
import { OrderCard } from "../components/OrderCard";
import { QuickInquirySheet } from "../components/QuickInquirySheet";
import { ReleaseExpiredButton } from "../components/ReleaseExpiredButton";
import { StatusTabs } from "../components/StatusTabs";
import { useOrders } from "../hooks";
import {
  type FunnelStatus,
  groupByStatus,
  STATUS_SLUGS,
  statusFromParam,
  summarizeFunnel,
} from "../logic";

export function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const orders = useOrders();
  const customers = useCustomers();
  const settings = useSettings();

  const active = statusFromParam(params.get("estado"));
  const money = {
    currency: settings.data?.currency,
    locale: settings.data?.locale,
  };

  const funnel = useMemo(
    () => summarizeFunnel(orders.data ?? []),
    [orders.data],
  );
  const groups = useMemo(() => groupByStatus(orders.data ?? []), [orders.data]);
  const names = useMemo(
    () => new Map((customers.data ?? []).map((c) => [c.id, c.name])),
    [customers.data],
  );

  const select = (status: FunnelStatus) =>
    setParams({ estado: STATUS_SLUGS[status] }, { replace: true });

  const list = groups[active];

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Pedidos</h1>
        <Button className="min-h-11 px-4" onClick={() => setInquiryOpen(true)}>
          <Plus size={18} aria-hidden /> Registrar consulta
        </Button>
      </div>
      <StatusTabs
        funnel={funnel}
        active={active}
        onChange={select}
        loading={orders.isLoading}
        {...money}
      />

      {orders.isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : orders.isError ? (
        <EmptyState
          title="No pudimos cargar los pedidos"
          description="Revisa tu conexión e intenta de nuevo."
          action={<Button onClick={() => orders.refetch()}>Reintentar</Button>}
        />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<ClipboardList size={40} aria-hidden />}
          title={`Sin pedidos en “${ORDER_STATUS_LABELS[active]}”`}
          description="Cuando armes una cotización, aparecerá aquí según su estado."
          action={
            <Link to="/cotizar">
              <Button>Cotizar</Button>
            </Link>
          }
        />
      ) : (
        <>
          {active === "reserved" && (
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-neutral-700">
                Por cobrar:{" "}
                <Money
                  cents={funnel.reserved.receivable}
                  {...money}
                  className="font-bold"
                />
              </p>
              <ReleaseExpiredButton />
            </div>
          )}
          <ul
            role="tabpanel"
            aria-label={ORDER_STATUS_LABELS[active]}
            className="flex flex-col gap-2"
          >
            {list.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                customerName={
                  order.customerId ? names.get(order.customerId) : undefined
                }
                {...money}
              />
            ))}
          </ul>
        </>
      )}
      <QuickInquirySheet
        open={inquiryOpen}
        onClose={() => setInquiryOpen(false)}
        onCreated={() => select("inquiry")}
      />
    </section>
  );
}
