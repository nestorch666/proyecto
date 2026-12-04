import { createMemoryRepos, type MemoryRepos } from "./mock/memoryRepos";
import type { Repositories } from "./repositories";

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

/** Elige la implementación según `VITE_DATA_SOURCE` (por defecto `mock`). */
export function getRepositories(): Repositories {
  const source = import.meta.env.VITE_DATA_SOURCE ?? "mock";
  if (source === "mock") return getMock();
  throw new Error(`VITE_DATA_SOURCE="${source}" aún no está implementado`);
}

/** Restaura los datos de demo (solo modo mock). */
export async function resetDemoData(): Promise<void> {
  await getMock().reset();
}
