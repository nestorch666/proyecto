import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("No se encontró #root");

createRoot(root).render(
  <StrictMode>
    <main className="mx-auto min-h-dvh max-w-md bg-white p-4">
      <h1 className="text-2xl font-bold text-pink-600">CRM Tienda</h1>
    </main>
  </StrictMode>,
);
