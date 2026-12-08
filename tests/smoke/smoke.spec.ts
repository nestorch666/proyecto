import { expect, type Page, test } from "@playwright/test";

/**
 * Pruebas de humo de producción (docs/operacion.md §6).
 * Solo lectura salvo el flujo completo, que necesita el buzón de pruebas de Supabase LOCAL
 * (`SMOKE_MAILPIT_URL`): en la nube el código llega por correo y no se automatiza.
 */

const deployed = Boolean(process.env.SMOKE_URL);
const supabaseUrl = process.env.SMOKE_SUPABASE_URL ?? "http://127.0.0.1:54321";
const anonKey =
  process.env.SMOKE_SUPABASE_ANON_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
const mailpit = process.env.SMOKE_MAILPIT_URL;

test.describe("la app publicada", () => {
  test("abre el acceso y protege las rutas (también con enlace directo)", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await expect(page).toHaveURL(/\/acceso/);
    await expect(page.getByLabel("Correo")).toBeVisible();
    // Enlace directo a una ruta interna: el rewrite SPA la sirve y el guard la redirige.
    await page.goto("/pedidos");
    await expect(page).toHaveURL(/\/acceso/);
    expect(errors).toEqual([]);
  });

  test("manifest y service worker se sirven", async ({ request }) => {
    const manifest = await request.get("/manifest.webmanifest");
    expect(manifest.ok()).toBe(true);
    expect((await manifest.json()).name).toBe("CRM Tienda");
    const sw = await request.get("/sw.js");
    expect(sw.ok()).toBe(true);
    expect(sw.headers()["content-type"]).toContain("javascript");
  });

  test("una ruta que no existe muestra la pantalla de error amable", async ({
    page,
  }) => {
    await page.goto("/esto/no/existe");
    // Sin sesión el guard manda al acceso; con sesión sería el 404. Ambas son pantallas válidas.
    await expect(
      page
        .getByLabel("Correo")
        .or(page.getByRole("heading", { name: "No encontramos esa página" })),
    ).toBeVisible();
  });

  test("cabeceras de seguridad (solo en la URL desplegada)", async ({
    request,
  }) => {
    test.skip(!deployed, "las cabeceras las pone Vercel, no el servidor local");
    const res = await request.get("/");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("default-src 'self'");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    const sw = await request.get("/sw.js");
    expect(sw.headers()["cache-control"]).toContain("max-age=0");
  });
});

test.describe("Supabase", () => {
  // Las claves nuevas (sb_publishable_…) no son JWT: solo van en `apikey`.
  const headers: Record<string, string> = anonKey.startsWith("eyJ")
    ? { apikey: anonKey, Authorization: `Bearer ${anonKey}` }
    : { apikey: anonKey };

  test("sin sesión no se ve ningún dato (permisos y RLS)", async ({
    request,
  }) => {
    for (const table of [
      "products",
      "variants",
      "customers",
      "orders",
      "payments",
    ]) {
      const res = await request.get(
        `${supabaseUrl}/rest/v1/${table}?select=id`,
        {
          headers,
        },
      );
      // Sin sesión: o se niega el acceso (401/403) o la RLS devuelve cero filas.
      if (res.status() === 200) {
        expect(await res.json(), `${table} sin sesión`).toEqual([]);
      } else {
        expect([401, 403], table).toContain(res.status());
      }
    }
  });

  test("sin sesión no se pueden ejecutar las funciones ni escribir", async ({
    request,
  }) => {
    const rpc = await request.post(
      `${supabaseUrl}/rest/v1/rpc/dashboard_metrics`,
      {
        headers,
        data: { p_store_id: "00000000-0000-0000-0000-000000000000" },
      },
    );
    expect([401, 403]).toContain(rpc.status());
    const insert = await request.post(`${supabaseUrl}/rest/v1/customers`, {
      headers,
      data: { name: "x", phone: "+50588000000" },
    });
    expect(insert.ok()).toBe(false);
  });
});

async function otp(email: string): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const list = await (await fetch(`${mailpit}/api/v1/messages`)).json();
    const m = (list.messages ?? []).find((x: { To: { Address: string }[] }) =>
      x.To.some((t) => t.Address === email),
    );
    if (m) {
      const full = await (
        await fetch(`${mailpit}/api/v1/message/${m.ID}`)
      ).json();
      const code = /\b(\d{6})\b/.exec(full.Text || full.HTML);
      if (code?.[1]) return code[1];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("No llegó el correo con el código");
}

async function signUp(page: Page) {
  const email = `smoke${Date.now()}@example.com`;
  await page.goto("/");
  await page.getByLabel("Correo").fill(email);
  await page.getByRole("button", { name: "Enviarme el código" }).click();
  await page.getByLabel("Código").fill(await otp(email));
  await page.waitForURL("**/bienvenida");
  await page.getByLabel("Nombre de tu tienda").fill("Tienda Humo");
  await page.getByRole("button", { name: "Crear mi tienda" }).click();
  await expect(page.getByRole("heading", { name: "Inicio" })).toBeVisible();
}

test.describe("flujo completo (Supabase local)", () => {
  test.skip(
    !mailpit || deployed,
    "necesita SMOKE_MAILPIT_URL y Supabase local",
  );

  test("registro, tienda, cliente, prenda, apartado con abono y Inicio", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await signUp(page);

    await page.goto("/clientes");
    await page.getByRole("button", { name: "Nuevo cliente" }).first().click();
    await page.getByRole("dialog").getByLabel("Nombre").fill("Ana Humo");
    await page
      .getByRole("dialog")
      .getByLabel("Teléfono")
      .fill("+505 8812 3456");
    await page.getByRole("button", { name: "Guardar cliente" }).click();
    await expect(page.getByText("Cliente Ana Humo guardado")).toBeVisible();

    await page.goto("/catalogo/nuevo");
    await page.getByLabel("Nombre").fill("Camisa Humo");
    await page.getByLabel("Categoría").fill("Ropa");
    await page.getByLabel("Precio minorista").fill("100");
    await page.getByRole("button", { name: "M", exact: true }).click();
    await page.getByRole("button", { name: "Negro", exact: true }).click();
    await page.getByRole("button", { name: "Crear prenda" }).click();
    await expect(page.getByText("Prenda creada")).toBeVisible();

    await page.goto("/cotizar");
    await page.getByRole("button", { name: /Elegir cliente/ }).click();
    await page
      .locator("[role=dialog] ul button", { hasText: "Ana Humo" })
      .click();
    await page.locator("ul button", { hasText: "Camisa Humo" }).first().click();
    await page
      .locator('[role=dialog] button[aria-label*="quedan"]:not([disabled])')
      .first()
      .click();
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await page.getByRole("button", { name: "Apartar", exact: true }).click();
    await page.getByLabel("Abono inicial (opcional)").fill("40");
    await page.getByRole("button", { name: "Confirmar apartado" }).click();
    await expect(page).toHaveURL(/\/pedidos\/[0-9a-f-]{36}/);

    await page.goto("/");
    await expect(page.getByText("C$100.00").first()).toBeVisible(); // en apartados
    await expect(page.getByText("C$60.00").first()).toBeVisible(); // por cobrar
    expect(errors).toEqual([]);
  });
});
