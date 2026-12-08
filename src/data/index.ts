import { createMemoryRepos, type MemoryRepos } from "./mock/memoryRepos";
import type { Repositories } from "./repositories";
import { createSupabaseCustomersRepo } from "./supabase/customersRepo";
import { createSupabaseOrdersRepo } from "./supabase/ordersRepo";
import { createSupabaseProductsRepo } from "./supabase/productsRepo";
import { createSupabaseSettingsRepo } from "./supabase/settingsRepo";

export type * from "./repositories";
export {
  DuplicatePhoneError,
  InvalidPaymentError,
  InvalidPhoneError,
  NotFoundError,
  OrderTransitionError,
} from "./repositories";

let mock: MemoryRepos | undefined;

function getMock(): MemoryRepos {
  mock ??= createMemoryRepos();
  return mock;
}

/** Repos de Supabase aún sin conectar (8.7): fallan con un mensaje claro. */
function notConnected<T extends object>(name: string): T {
  return new Proxy({} as T, {
    get: (_target, method) => () =>
      Promise.reject(
        new Error(`${name}.${String(method)} aún no está conectado a Supabase`),
      ),
  });
}

let supabaseRepos: Repositories | undefined;

function getSupabaseRepos(): Repositories {
  supabaseRepos ??= {
    products: createSupabaseProductsRepo(),
    settings: createSupabaseSettingsRepo(),
    customers: createSupabaseCustomersRepo(),
    orders: createSupabaseOrdersRepo(),
    metrics: notConnected("metrics"),
  };
  return supabaseRepos;
}

/** Elige la implementación según `VITE_DATA_SOURCE` (por defecto `mock`). */
export function getRepositories(): Repositories {
  const source = import.meta.env.VITE_DATA_SOURCE ?? "mock";
  if (source === "mock") return getMock();
  if (source === "supabase") return getSupabaseRepos();
  throw new Error(
    `VITE_DATA_SOURCE="${source}" no es válido (mock | supabase)`,
  );
}

/** Restaura los datos de demo (solo modo mock). */
export async function resetDemoData(): Promise<void> {
  if (import.meta.env.VITE_DATA_SOURCE === "supabase") {
    throw new Error("Reiniciar la demo solo existe en modo mock");
  }
  await getMock().reset();
}
