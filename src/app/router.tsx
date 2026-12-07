import { createBrowserRouter } from "react-router";
import { Skeleton } from "../components/ui/Skeleton";
import { AuthGate, GuestGate } from "../features/auth/components/AuthGate";
import { StoreReadyPage } from "../features/auth/pages/StoreReadyPage";
import { DashboardPage } from "../features/dashboard/pages/DashboardPage";
import { authEnabled } from "../lib/supabase";
import { AppShell } from "./AppShell";

/** Pantallas con carga diferida: cada ruta baja su código solo al visitarla. */
const lazyPage = (
  load: () => Promise<Record<string, React.ComponentType>>,
  name: string,
) => ({
  lazy: async () => ({ Component: (await load())[name] }),
});

function ShellFallback() {
  return (
    <div className="mx-auto min-h-dvh max-w-md bg-white p-4" aria-busy="true">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="mt-4 h-32 w-full" />
    </div>
  );
}

export const router = createBrowserRouter([
  {
    element: <GuestGate need="none" />,
    HydrateFallback: ShellFallback,
    children: [
      {
        path: "acceso",
        ...lazyPage(
          () => import("../features/auth/pages/LoginPage"),
          "LoginPage",
        ),
      },
    ],
  },
  {
    element: <GuestGate need="store" />,
    HydrateFallback: ShellFallback,
    children: [
      {
        path: "bienvenida",
        ...lazyPage(
          () => import("../features/auth/pages/OnboardingPage"),
          "OnboardingPage",
        ),
      },
    ],
  },
  {
    element: <AuthGate />,
    HydrateFallback: ShellFallback,
    children: [
      {
        element: <AppShell />,
        children: [
          {
            index: true,
            // Hasta conectar las pantallas de datos (8.4–8.6), Supabase muestra un inicio provisional.
            element: authEnabled ? <StoreReadyPage /> : <DashboardPage />,
          },
          {
            path: "catalogo",
            ...lazyPage(
              () => import("../features/catalog/pages/CatalogPage"),
              "CatalogPage",
            ),
          },
          {
            path: "catalogo/nuevo",
            ...lazyPage(
              () => import("../features/catalog/pages/ProductFormPage"),
              "ProductFormPage",
            ),
          },
          {
            path: "catalogo/:productId",
            ...lazyPage(
              () => import("../features/catalog/pages/ProductDetailPage"),
              "ProductDetailPage",
            ),
          },
          {
            path: "catalogo/:productId/editar",
            ...lazyPage(
              () => import("../features/catalog/pages/ProductFormPage"),
              "ProductFormPage",
            ),
          },
          {
            path: "cotizar",
            ...lazyPage(
              () => import("../features/quote/pages/QuotePage"),
              "QuotePage",
            ),
          },
          {
            path: "pedidos",
            ...lazyPage(
              () => import("../features/orders/pages/OrdersPage"),
              "OrdersPage",
            ),
          },
          {
            path: "pedidos/:orderId",
            ...lazyPage(
              () => import("../features/orders/pages/OrderDetailPage"),
              "OrderDetailPage",
            ),
          },
          {
            path: "clientes",
            ...lazyPage(
              () => import("../features/customers/pages/CustomersPage"),
              "CustomersPage",
            ),
          },
          {
            path: "clientes/:customerId",
            ...lazyPage(
              () => import("../features/customers/pages/CustomerDetailPage"),
              "CustomerDetailPage",
            ),
          },
          {
            path: "ajustes",
            ...lazyPage(
              () => import("../features/settings/pages/SettingsPage"),
              "SettingsPage",
            ),
          },
          {
            path: "dev/ui",
            ...lazyPage(() => import("../features/dev/UiKitPage"), "UiKitPage"),
          },
        ],
      },
    ],
  },
]);
