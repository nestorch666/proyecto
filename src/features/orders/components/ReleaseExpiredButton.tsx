import { useMemo, useState } from "react";
import { Button } from "../../../components/ui/Button";
import { useCustomers } from "../../customers/hooks";
import { useSettings } from "../../settings/hooks";
import { useOrders } from "../hooks";
import { expiredReservations } from "../logic";
import { ReleaseExpiredSheet } from "./ReleaseExpiredSheet";

/** Botón "Liberar vencidos (N)" con su hoja; no se muestra si no hay vencidos. */
export function ReleaseExpiredButton({ className }: { className?: string }) {
  const orders = useOrders();
  const customers = useCustomers();
  const settings = useSettings();
  const [open, setOpen] = useState(false);
  const expired = useMemo(
    () => expiredReservations(orders.data ?? []),
    [orders.data],
  );
  const names = useMemo(
    () => new Map((customers.data ?? []).map((c) => [c.id, c.name])),
    [customers.data],
  );
  if (expired.length === 0) return null;
  return (
    <>
      <Button
        variant="secondary"
        {...(className && { className })}
        onClick={() => setOpen(true)}
      >
        Liberar vencidos ({expired.length})
      </Button>
      <ReleaseExpiredSheet
        open={open}
        onClose={() => setOpen(false)}
        expired={expired}
        names={names}
        currency={settings.data?.currency}
        locale={settings.data?.locale}
      />
    </>
  );
}
