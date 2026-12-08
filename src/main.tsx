import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { AppErrorBoundary } from "./app/ErrorScreen";
import { Providers } from "./app/providers";
import { router } from "./app/router";
import { UpdatePrompt } from "./app/UpdatePrompt";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("No se encontró #root");

createRoot(root).render(
  <StrictMode>
    <AppErrorBoundary>
      <Providers>
        <RouterProvider router={router} />
        <UpdatePrompt />
      </Providers>
    </AppErrorBoundary>
  </StrictMode>,
);
