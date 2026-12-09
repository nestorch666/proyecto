import { createMemoryRepos, type MemoryRepos } from "./mock/memoryRepos";
import type { Repositories } from "./repositories";
import { createSupabaseCustomersRepo } from "./supabase/customersRepo";
import { createSupabaseMetricsRepo } from "./supabase/metricsRepo";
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
  RateLimitError,
} from "./repositories";

let mock: MemoryRepos | undefined;

function getMock(): MemoryRepos {
  mock ??= createMemoryRepos();
  return mock;
}

const unavailablePublicCatalog: Repositories["publicCatalog"] = {
  getCatalog: () =>
    Promise.reject(
      new Error("El catálogo público con Supabase aún no está conectado (9.6)"),
    ),
  submitRequest: () =>
    Promise.reject(
      new Error("El catálogo público con Supabase aún no está conectado (9.6)"),
    ),
};

let supabaseRepos: Repositories | undefined;

function getSupabaseRepos(): Repositories {
  supabaseRepos ??= {
    products: createSupabaseProductsRepo(),
    settings: createSupabaseSettingsRepo(),
    customers: createSupabaseCustomersRepo(),
    orders: createSupabaseOrdersRepo(),
    metrics: createSupabaseMetricsRepo(),
    // Llega con la tarea 9.6 (funciones públicas de la base).
    publicCatalog: unavailablePublicCatalog,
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
