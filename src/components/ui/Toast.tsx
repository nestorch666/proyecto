import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { ToastContext } from "./toastContext";

type Item = { id: number; message: string };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const nextId = useRef(0);

  const show = useCallback((message: string) => {
    const id = nextId.current++;
    setItems((cur) => [...cur, { id, message }]);
    setTimeout(() => setItems((cur) => cur.filter((i) => i.id !== id)), 3000);
  }, []);
  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] mx-auto flex max-w-md flex-col items-center gap-2 px-4"
      >
        {items.map((i) => (
          <div
            key={i.id}
            role="status"
            className="rounded-xl bg-neutral-900 px-4 py-3 text-sm font-medium text-white shadow-lg"
          >
            {i.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
