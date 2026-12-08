import { Component, type ErrorInfo, type ReactNode } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router";
import { describeError } from "./errors";

/** Pantalla de error a pantalla completa, sin depender de datos ni de proveedores. */
export function ErrorScreen({ error }: { error: unknown }) {
  const view = describeError(error);
  return (
    <main
      role="alert"
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 bg-white p-6 text-neutral-900"
    >
      <h1 className="text-2xl font-bold">{view.title}</h1>
      <p className="text-neutral-700">{view.message}</p>
      <button
        type="button"
        className="inline-flex min-h-12 items-center justify-center rounded-xl bg-pink-600 px-5 text-base font-semibold text-white active:bg-pink-800"
        onClick={() => window.location.reload()}
      >
        {view.stale ? "Recargar" : "Reintentar"}
      </button>
      <a
        href="/"
        className="inline-flex min-h-12 items-center justify-center rounded-xl bg-neutral-100 px-5 text-base font-semibold text-neutral-900 active:bg-neutral-200"
      >
        Ir al inicio
      </a>
    </main>
  );
}

/** `ErrorBoundary` de las rutas (errores al cargar o renderizar una pantalla). */
export function RouteErrorScreen() {
  const error = useRouteError();
  if (!isRouteErrorResponse(error)) console.error(error);
  return <ErrorScreen error={error} />;
}

/** Red de seguridad fuera del router (proveedores, render raíz). */
export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: unknown; failed: boolean }
> {
  state = { error: null as unknown, failed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    return this.state.failed ? (
      <ErrorScreen error={this.state.error} />
    ) : (
      this.props.children
    );
  }
}
