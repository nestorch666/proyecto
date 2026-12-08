import { useRegisterSW } from "virtual:pwa-register/react";

/** Cada cuánto se busca una versión nueva con la app abierta. */
const CHECK_EVERY_MS = 60 * 60 * 1000;

/** Aviso (no invasivo) cuando hay una versión nueva: se actualiza cuando la persona decide. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (registration) {
        setInterval(() => void registration.update(), CHECK_EVERY_MS);
      }
    },
  });

  if (!needRefresh) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-neutral-900 p-3 pl-4 text-white shadow-lg"
    >
      <p className="flex-1 text-sm">Hay una versión nueva de la app.</p>
      <button
        type="button"
        className="min-h-11 rounded-xl bg-pink-600 px-4 text-sm font-semibold active:bg-pink-800"
        onClick={() => void updateServiceWorker(true)}
      >
        Actualizar
      </button>
      <button
        type="button"
        aria-label="Cerrar aviso"
        className="min-h-11 min-w-11 rounded-xl text-lg active:bg-neutral-700"
        onClick={() => setNeedRefresh(false)}
      >
        ×
      </button>
    </div>
  );
}
