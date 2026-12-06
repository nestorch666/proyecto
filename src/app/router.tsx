import { createBrowserRouter } from "react-router";
import { CatalogPage } from "../features/catalog/pages/CatalogPage";
import { ProductDetailPage } from "../features/catalog/pages/ProductDetailPage";
import { ProductFormPage } from "../features/catalog/pages/ProductFormPage";
import { CustomerDetailPage } from "../features/customers/pages/CustomerDetailPage";
import { CustomersPage } from "../features/customers/pages/CustomersPage";
import { DashboardPage } from "../features/dashboard/pages/DashboardPage";
import { UiKitPage } from "../features/dev/UiKitPage";
import { OrderDetailPage } from "../features/orders/pages/OrderDetailPage";
import { OrdersPage } from "../features/orders/pages/OrdersPage";
import { QuotePage } from "../features/quote/pages/QuotePage";
import { SettingsPage } from "../features/settings/pages/SettingsPage";
import { AppShell } from "./AppShell";

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "catalogo", element: <CatalogPage /> },
      { path: "catalogo/nuevo", element: <ProductFormPage /> },
      { path: "catalogo/:productId", element: <ProductDetailPage /> },
      { path: "catalogo/:productId/editar", element: <ProductFormPage /> },
      { path: "cotizar", element: <QuotePage /> },
      { path: "pedidos", element: <OrdersPage /> },
      { path: "pedidos/:orderId", element: <OrderDetailPage /> },
      { path: "ajustes", element: <SettingsPage /> },
      { path: "dev/ui", element: <UiKitPage /> },
      { path: "clientes", element: <CustomersPage /> },
      { path: "clientes/:customerId", element: <CustomerDetailPage /> },
    ],
  },
]);
