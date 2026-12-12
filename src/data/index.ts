import { createMemoryRepos, type MemoryRepos } from "./mock/memoryRepos";
import type { DemoRole } from "./mock/staffMemory";
import type { Repositories } from "./repositories";
import { createSupabaseCustomersRepo } from "./supabase/customersRepo";
import { createSupabaseMetricsRepo } from "./supabase/metricsRepo";
import { createSupabaseOrdersRepo } from "./supabase/ordersRepo";
import { createSupabaseProductsRepo } from "./supabase/productsRepo";
import { createSupabasePublicCatalogRepo } from "./supabase/publicCatalogRepo";
import { createSupabaseSettingsRepo } from "./supabase/settingsRepo";
import {
  createSupabaseActivityRepo,
  createSupabaseStaffRepo,
} from "./supabase/staffRepo";

export type * from "./repositories";
export {
  DuplicatePhoneError,
  InvalidPaymentError,
  InvalidPhoneError,
  NotFoundError,
  OrderTransitionError,
  PermissionError,
  RateLimitError,
  StaffError,
} from "./repositories";

let mock: MemoryRepos | undefined;

function getMock(): MemoryRepos {
  mock ??= createMemoryRepos();
  return mock;
}

let supabaseRepos: Repositories | undefined;

function getSupabaseRepos(): Repositories {
  supabaseRepos ??= {
    products: createSupabaseProductsRepo(),
    settings: createSupabaseSettingsRepo(),
    customers: createSupabaseCustomersRepo(),
    orders: createSupabaseOrdersRepo(),
    metrics: createSupabaseMetricsRepo(),
    publicCatalog: createSupabasePublicCatalogRepo(),
    staff: createSupabaseStaffRepo(),
    activity: createSupabaseActivityRepo(),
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

export type { DemoRole } from "./mock/staffMemory";
export { DEMO_ACCOUNTS } from "./mock/staffMemory";

/** `true` en modo demo (mock): existe el selector de rol. */
export const isDemo = (import.meta.env.VITE_DATA_SOURCE ?? "mock") === "mock";

/** Solo demo: entrar como otra cuenta de demo (dueña, catálogo o ventas). */
export function setDemoRole(role: DemoRole): void {
  if (!isDemo) throw new Error("El selector de rol solo existe en modo demo");
  getMock().setDemoRole(role);
}

export function getDemoRole(): DemoRole {
  return getMock().demoRole();
}

/** Restaura los datos de demo (solo modo mock). */
export async function resetDemoData(): Promise<void> {
  if (import.meta.env.VITE_DATA_SOURCE === "supabase") {
    throw new Error("Reiniciar la demo solo existe en modo mock");
  }
  await getMock().reset();
}
