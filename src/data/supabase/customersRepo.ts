import { z } from "zod";
import { type Customer, CustomerSchema } from "../../domain/schemas";
import { normalizePhone } from "../../lib/phone";
import { getSupabase } from "../../lib/supabase";
import {
  type CustomersRepo,
  DuplicatePhoneError,
  InvalidPhoneError,
  NotFoundError,
} from "../repositories";
import { getActiveStoreId } from "./context";
import { customerFromRow, customerToInsert, customerToUpdate } from "./mappers";
import type { Json } from "./types";

const ImportResultSchema = z.object({ created: z.number().int().min(0) });

/** Código de Postgres para "violación de restricción única". */
const UNIQUE_VIOLATION = "23505";

/**
 * Clientes de la tienda activa. La búsqueda por nombre / dígitos del teléfono y el
 * resumen de historial (última compra, saldo) se calculan en el cliente sobre `list()`
 * y los pedidos (`features/customers/logic.ts`), igual que con el mock.
 */
export function createSupabaseCustomersRepo(): CustomersRepo {
  async function byPhone(
    storeId: string,
    phone: string,
  ): Promise<Customer | null> {
    const { data, error } = await getSupabase()
      .from("customers")
      .select("*")
      .eq("store_id", storeId)
      .eq("phone", phone)
      .maybeSingle();
    if (error) throw error;
    return data ? customerFromRow(data) : null;
  }

  return {
    async list() {
      const { data, error } = await getSupabase().from("customers").select("*");
      if (error) throw error;
      // Mismo orden que el mock (la colación de la BD no es "es").
      return data
        .map(customerFromRow)
        .sort((a, b) => a.name.localeCompare(b.name, "es"));
    },

    async get(id) {
      const { data, error } = await getSupabase()
        .from("customers")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new NotFoundError("Cliente", id);
      return customerFromRow(data);
    },

    async findByPhone(phone) {
      const storeId = await getActiveStoreId();
      return byPhone(storeId, normalizePhone(phone) ?? phone);
    },

    async save(input) {
      const sb = getSupabase();
      const storeId = await getActiveStoreId();
      const phone = normalizePhone(input.phone);
      if (!phone) throw new InvalidPhoneError();

      // Aviso amistoso antes de intentar (la restricción única es la garantía real).
      const sameDigits = await byPhone(storeId, phone);
      if (sameDigits && sameDigits.id !== input.id) {
        throw new DuplicatePhoneError(sameDigits);
      }

      let previous: Customer | undefined;
      if (input.id) {
        const { data, error } = await sb
          .from("customers")
          .select("*")
          .eq("id", input.id)
          .maybeSingle();
        if (error) throw error;
        previous = data ? customerFromRow(data) : undefined;
      }

      const customer = CustomerSchema.parse({
        ...input,
        phone,
        id: input.id ?? crypto.randomUUID(),
        createdAt: previous?.createdAt ?? new Date().toISOString(),
      });

      const result = previous
        ? await sb
            .from("customers")
            .update(customerToUpdate(customer))
            .eq("id", customer.id)
            .select()
            .single()
        : await sb
            .from("customers")
            .insert(customerToInsert(customer, storeId))
            .select()
            .single();

      if (result.error) {
        // Otra persona guardó el mismo teléfono entre la consulta y el guardado.
        if (result.error.code === UNIQUE_VIOLATION) {
          const existing = await byPhone(storeId, phone);
          if (existing && existing.id !== customer.id) {
            throw new DuplicatePhoneError(existing);
          }
        }
        throw result.error;
      }
      return customerFromRow(result.data);
    },

    /** Una sola RPC (una transacción); los teléfonos ya registrados se omiten. */
    async importMany(list) {
      const storeId = await getActiveStoreId();
      const customers = list.map((c) => CustomerSchema.parse(c));
      const { data, error } = await getSupabase().rpc("import_customers", {
        p_store_id: storeId,
        p_rows: customers.map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          usualSize: c.usualSize ?? null,
          tags: c.tags,
          notes: c.notes ?? null,
        })) as Json,
      });
      if (error) throw error;
      return ImportResultSchema.parse(data);
    },
  };
}
