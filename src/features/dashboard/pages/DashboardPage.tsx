import { Button } from "../../../components/ui/Button";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useResetDemoData } from "../../settings/hooks";
import { useCounts } from "../hooks";

export function DashboardPage() {
  const { data, isPending } = useCounts();
  const reset = useResetDemoData();

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">Inicio</h1>
      {isPending ? (
        <Skeleton className="h-5 w-64" />
      ) : (
        <p className="text-neutral-700">
          {data?.products} productos · {data?.customers} clientes ·{" "}
          {data?.orders} pedidos
        </p>
      )}
      {/* Temporal (Fase 1): restablecer datos de demo desde el celular. */}
      <Button
        variant="secondary"
        disabled={reset.isPending}
        onClick={() => reset.mutate()}
      >
        Restablecer datos de demo
      </Button>
    </section>
  );
}
