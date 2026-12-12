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

  test("el link público no pide sesión (un link inexistente muestra aviso, no el acceso)", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/c/no-existe-9-6");
    await expect(page).toHaveURL(/\/c\/no-existe-9-6$/);
    await expect(
      page.getByRole("heading", { name: "Catálogo no disponible" }),
    ).toBeVisible();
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
      // Etapa 5 (0011/0012): personal, invitaciones e historial.
      "store_members",
      "store_invitations",
      "activity_log",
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

  // 9.6 · Exactamente dos funciones están abiertas al público (0009_public_catalog.sql).
  test("sin sesión SOLO se pueden ejecutar las dos funciones del catálogo público", async ({
    request,
  }) => {
    const call = (fn: string, data: Record<string, unknown>) =>
      request.post(`${supabaseUrl}/rest/v1/rpc/${fn}`, { headers, data });

    // Abiertas: responden (aquí con un link que no existe: no leen ni escriben nada).
    for (const [fn, data] of [
      ["public_catalog", { p_slug: "no-existe-9-6" }],
      ["submit_catalog_request", { p_slug: "no-existe-9-6", p_request: {} }],
    ] as const) {
      const res = await call(fn, data);
      expect(res.status(), fn).toBe(400);
      expect((await res.json()).message, fn).toBe("not_found");
    }

    // Cerradas: el resto de las funciones sigue exigiendo sesión.
    const zero = "00000000-0000-0000-0000-000000000000";
    for (const [fn, data] of [
      ["dashboard_metrics", { p_store_id: zero }],
      ["mark_order_seen", { p_order_id: zero }],
      ["set_order_customer", { p_order_id: zero, p_customer_id: zero }],
      ["create_order", { p_store_id: zero, p_input: {} }],
      ["transition_order", { p_order_id: zero, p_to: "reserved" }],
      // Etapa 5: funciones del personal (solo con sesión).
      ["my_access", {}],
      ["accept_invitation", {}],
      [
        "invite_member",
        { p_store_id: zero, p_email: "x@x.dev", p_role: "seller" },
      ],
      ["revoke_invitation", { p_invitation_id: zero }],
      [
        "set_member_role",
        { p_store_id: zero, p_user_id: zero, p_role: "seller" },
      ],
      ["suspend_member", { p_store_id: zero, p_user_id: zero }],
      ["reactivate_member", { p_store_id: zero, p_user_id: zero }],
      ["remove_member", { p_store_id: zero, p_user_id: zero }],
      ["import_catalog", { p_store_id: zero, p_products: [], p_variants: [] }],
    ] as const) {
      const res = await call(fn, data);
      expect([401, 403], fn).toContain(res.status());
    }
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

  test("catálogo público: activar el link, pedir como clienta y recibir la solicitud", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await signUp(page);

    await page.goto("/catalogo/nuevo");
    await page.getByLabel("Nombre").fill("Blusa Link");
    await page.getByLabel("Categoría").fill("Ropa");
    await page.getByLabel("Precio minorista").fill("100");
    await page.getByRole("button", { name: "M", exact: true }).click();
    await page.getByRole("button", { name: "Negro", exact: true }).click();
    await page.getByRole("button", { name: "Crear prenda" }).click();
    await expect(page.getByText("Prenda creada")).toBeVisible();

    // La tienda activa el catálogo con su link.
    await page.goto("/ajustes");
    await page.getByLabel("Mostrar mi catálogo a clientes con un link").check();
    await page.getByLabel("Link de tu catálogo").fill("tienda-humo");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Ajustes guardados")).toBeVisible();

    // La clienta abre el link y envía su solicitud (2 unidades).
    await page.goto("/c/tienda-humo");
    await expect(page.getByText("Blusa Link")).toBeVisible();
    await page.locator("ul li button:not([disabled])").first().click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Aumentar" }).click();
    await sheet.getByRole("button", { name: "Agregar a mi selección" }).click();
    await page.getByRole("button", { name: /Ver mi selección/ }).click();
    await page.getByLabel("Tu nombre").fill("Clienta Link");
    await page.getByLabel("Tu teléfono (WhatsApp)").fill("8899-0011");
    await page.getByRole("button", { name: "Enviar solicitud" }).click();
    await expect(
      page.getByText("¡Listo, recibimos tu solicitud!"),
    ).toBeVisible();

    // La tienda la recibe: aviso en Pedidos, detalle con contacto y marcada como vista.
    await page.goto("/pedidos?estado=pregunto");
    const card = page.locator('a[href^="/pedidos/"]', {
      hasText: "Clienta Link",
    });
    await expect(card.getByText("Nuevo", { exact: true })).toBeVisible();
    await card.click();
    await expect(page.getByRole("heading", { name: "Contacto" })).toBeVisible();
    await expect(page.getByText("+50588990011")).toBeVisible();
    await page.goto("/pedidos?estado=pregunto");
    await expect(
      page.locator('a[href^="/pedidos/"]', { hasText: "Clienta Link" }),
    ).toBeVisible();
    await expect(page.getByText("Nuevo", { exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
