import { useCallback, useEffect, useState } from "react";
import type { CatalogRequestItem } from "../../domain/schemas";
import { addToSelection, parseStoredSelection, setLineCount } from "./logic";

const keyOf = (slug: string) => `crm-tienda:catalog-selection:${slug}`;

function read(slug: string): string | null {
  try {
    return sessionStorage.getItem(keyOf(slug));
  } catch {
    return null; // acceso bloqueado (modo privado)
  }
}

/**
 * "Mi selección" de la clienta. Se guarda en `sessionStorage` para que un
 * refresco o un "atrás" accidental no la pierda; no es dato del servidor.
 */
export function useSelection(slug: string) {
  const [items, setItems] = useState<CatalogRequestItem[]>(() =>
    parseStoredSelection(read(slug)),
  );

  useEffect(() => {
    try {
      if (items.length === 0) sessionStorage.removeItem(keyOf(slug));
      else sessionStorage.setItem(keyOf(slug), JSON.stringify(items));
    } catch {
      // storage bloqueado: la selección sigue en memoria
    }
  }, [slug, items]);

  /** `false` si pasaría los límites (la selección no cambia). */
  const add = useCallback(
    (item: CatalogRequestItem): boolean => {
      const result = addToSelection(items, item);
      if (result.ok) setItems(result.items);
      return result.ok;
    },
    [items],
  );

  const setCount = useCallback(
    (index: number, packCount: number) =>
      setItems((prev) => setLineCount(prev, index, packCount)),
    [],
  );

  const clear = useCallback(() => setItems([]), []);

  return { items, setItems, add, setCount, clear };
}
