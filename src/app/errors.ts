/** Texto para la pantalla de error global. Lógica pura: sin React ni IO. */

export type ErrorView = {
  title: string;
  message: string;
  /** Una versión nueva reemplazó los archivos: recargar lo arregla. */
  stale: boolean;
};

const CHUNK_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /loading chunk [\w-]+ failed/i,
  /loading css chunk/i,
];

export function isStaleBundleError(error: unknown): boolean {
  const text =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
        ? error
        : "";
  return CHUNK_PATTERNS.some((p) => p.test(text));
}

/** Errores de ruta (404, etc.) que React Router entrega como objetos con `status`. */
function routeStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" ? status : undefined;
}

export function describeError(error: unknown): ErrorView {
  if (isStaleBundleError(error)) {
    return {
      title: "Hay una versión nueva",
      message:
        "La app se actualizó mientras la tenías abierta. Recárgala para continuar; tus datos están a salvo.",
      stale: true,
    };
  }
  if (routeStatus(error) === 404) {
    return {
      title: "No encontramos esa página",
      message: "El enlace no existe o ya no está disponible.",
      stale: false,
    };
  }
  return {
    title: "Algo salió mal",
    message:
      "Ocurrió un error inesperado. Intenta de nuevo; si sigue pasando, avisa a soporte.",
    stale: false,
  };
}
