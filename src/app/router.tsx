import { createBrowserRouter } from "react-router";
import { Skeleton } from "../components/ui/Skeleton";
import { AuthGate, GuestGate } from "../features/auth/components/AuthGate";
import { DashboardPage } from "../features/dashboard/pages/DashboardPage";
import { RequirePermission } from "../features/staff/components/RequirePermission";
import { AppShell } from "./AppShell";
import { RouteErrorScreen } from "./ErrorScreen";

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
    // Catálogo público: sin sesión, sin barra de navegación del CRM.
    path: "c/:slug",
    HydrateFallback: ShellFallback,
    ErrorBoundary: RouteErrorScreen,
    ...lazyPage(
      () => import("../features/publicCatalog/pages/PublicCatalogPage"),
      "PublicCatalogPage",
    ),
  },
  {
    element: <GuestGate need="none" />,
    HydrateFallback: ShellFallback,
    ErrorBoundary: RouteErrorScreen,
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
    ErrorBoundary: RouteErrorScreen,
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
    ErrorBoundary: RouteErrorScreen,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          {
            path: "catalogo",
            ...lazyPage(
              () => import("../features/catalog/pages/CatalogPage"),
              "CatalogPage",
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
            // 11.4: crear/editar prendas y categorías → owner y catalog_manager.
            element: <RequirePermission permission="catalog.manage" />,
            children: [
              {
                path: "catalogo/nuevo",
                ...lazyPage(
                  () => import("../features/catalog/pages/ProductFormPage"),
                  "ProductFormPage",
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
                path: "admin/categorias",
                ...lazyPage(
                  () => import("../features/admin/pages/CategoriesPage"),
                  "CategoriesPage",
                ),
              },
            ],
          },
          {
            element: <RequirePermission permission="admin.view" />,
            children: [
              {
                path: "admin",
                ...lazyPage(
                  () => import("../features/admin/pages/AdminPage"),
                  "AdminPage",
                ),
              },
            ],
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
            path: "seguimiento",
            ...lazyPage(
              () => import("../features/customers/pages/FollowUpPage"),
              "FollowUpPage",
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
            element: <RequirePermission permission="staff.manage" />,
            children: [
              {
                path: "admin/usuarios",
                ...lazyPage(
                  () => import("../features/admin/pages/UsersPage"),
                  "UsersPage",
                ),
              },
            ],
          },
          {
            element: <RequirePermission permission="activity.view" />,
            children: [
              {
                path: "admin/historial",
                ...lazyPage(
                  () => import("../features/admin/pages/HistoryPage"),
                  "HistoryPage",
                ),
              },
            ],
          },
          {
            // Ajustes generales y catálogo público: solo la dueña.
            element: <RequirePermission permission="settings.manage" />,
            children: [
              {
                path: "ajustes",
                ...lazyPage(
                  () => import("../features/settings/pages/SettingsPage"),
                  "SettingsPage",
                ),
              },
            ],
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
