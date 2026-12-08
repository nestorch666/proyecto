import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  orderFromRow,
  productFromRow,
  variantFromRow,
} from "../../src/data/supabase/mappers";
import { dashboardFromRpc } from "../../src/data/supabase/metricsMapper";
import { computeDashboard } from "../../src/domain/metrics";

/**
 * Paridad RPC ↔ mock. Solo corre desde `npm run db:test:parity` (necesita la base local y
 * `PARITY_DIR` con rows.json y rpc.json); en `npm test` se omite.
 * Con `TZ` = zona de la tienda, `computeDashboard` (zona del dispositivo) y la RPC (zona de la
 * tienda) deben dar EXACTAMENTE lo mismo.
 */
it.skipIf(!process.env.PARITY_DIR)(
  "RPC == computeDashboard (mock) sobre el mismo dataset",
  () => {
    const dir = process.env.PARITY_DIR as string;
    const rows = JSON.parse(readFileSync(`${dir}/rows.json`, "utf8"));
    const rpc = JSON.parse(readFileSync(`${dir}/rpc.json`, "utf8"));
    const expected = computeDashboard({
      orders: rows.orders.map(orderFromRow),
      products: rows.products.map(productFromRow),
      variants: rows.variants.map(variantFromRow),
      now: new Date(),
    });
    const actual = dashboardFromRpc(rpc);
    console.log(
      `TZ=${process.env.TZ} ventas=${actual.salesToday.count} apartados=${actual.reservedCount} porVencer=${actual.dueSoon.length} lowStock=${actual.lowStock.length} tallasSemana=${actual.topSizes.week.map((s) => `${s.size}:${s.count}`).join(",")}`,
    );
    expect(actual).toEqual(expected);
    expect(actual.reservedCount).toBeGreaterThan(5);
  },
);
