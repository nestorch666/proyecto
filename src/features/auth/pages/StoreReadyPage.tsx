import { Store } from "lucide-react";
import { EmptyState } from "../../../components/ui/EmptyState";
import { useActiveStore } from "../activeStore";

/**
 * Inicio en modo Supabase hasta que las pantallas de datos se conecten (8.4–8.6).
 */
export function StoreReadyPage() {
  const store = useActiveStore();
  return (
    <EmptyState
      icon={<Store size={48} aria-hidden />}
      title={`¡Listo, ${store.storeName}!`}
      description="Tu tienda está creada y tu cuenta protegida. Muy pronto podrás cargar tu catálogo, clientes y pedidos desde aquí."
    />
  );
}
