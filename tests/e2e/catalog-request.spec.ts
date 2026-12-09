import { expect, test } from "@playwright/test";

/**
 * Catálogo público → CRM (demo): la clienta envía una solicitud, la tienda la ve como
 * nueva, la abre, guarda a la persona como cliente y la convierte en cotización.
 * Cada test parte del seed (el mock persiste en localStorage, nuevo por contexto).
 */

test("solicitud del catálogo: aviso, detalle, guardar cliente y cotizar", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1. La clienta pide 2 docenas de una prenda.
  await page.goto("/c/tienda-demo");
  await expect(
    page.getByRole("heading", { name: "Casa Urbana" }),
  ).toBeVisible();
  await page.locator("ul li button:not([disabled])").first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: /Docena · 12/ }).click();
  await sheet.getByRole("button", { name: "Aumentar" }).click();
  await expect(sheet.getByText("= 24 prendas")).toBeVisible();
  if (
    (await sheet.getByRole("button", { name: "Elige una talla" }).count()) > 0
  ) {
    await sheet
      .locator("fieldset", { hasText: "Talla" })
      .locator("button:not([disabled])")
      .first()
      .click();
  }
  await sheet.getByRole("button", { name: "Agregar a mi selección" }).click();
  await page.getByRole("button", { name: /Ver mi selección/ }).click();
  await page.getByLabel("Tu nombre").fill("Ana Visitante");
  await page.getByLabel("Tu teléfono (WhatsApp)").fill("7700-1122");
  await page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(page.getByText("¡Listo, recibimos tu solicitud!")).toBeVisible();
  await expect(page.getByText(/solicitud #0022/)).toBeVisible();

  // 2. La tienda ve el aviso: conteo en "Pedidos" (barra inferior) y tarjeta nueva.
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: /Pedidos.*1 solicitud nueva/ }),
  ).toBeVisible();
  const home = page.getByRole("region", { name: "Solicitudes del catálogo" });
  await expect(home).toContainText("#0022");
  await expect(home).toContainText("Ana Visitante");
  await expect(home).toContainText("24 prendas");
  await page.goto("/pedidos?estado=pregunto");
  const card = page.locator('a[href^="/pedidos/"]', { hasText: "#0022" });
  await expect(card.getByText("Nuevo", { exact: true })).toBeVisible();
  await expect(card).toContainText("Ana Visitante");
  await expect(card).toContainText("Catálogo");

  // 3. Detalle: contacto, presentación por prenda y "Guardar como cliente".
  await card.click();
  await expect(
    page.getByRole("heading", { name: "Pedido #0022" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Contacto" })).toBeVisible();
  await expect(page.getByText("+50577001122")).toBeVisible();
  await expect(page.getByText(/2 docenas \(24 u\.\) ×/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Escribir por WhatsApp" }),
  ).toHaveAttribute("href", "https://wa.me/50577001122");

  // Abrirla la marca como vista: el conteo y la insignia desaparecen.
  await expect(
    page.getByRole("link", { name: /Pedidos.*solicitud/ }),
  ).toHaveCount(0);
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Solicitudes del catálogo" }),
  ).toContainText("Sin solicitudes nuevas");
  await page.goto("/pedidos?estado=pregunto");
  await expect(
    page.locator('a[href^="/pedidos/"]', { hasText: "#0022" }),
  ).toBeVisible();
  await expect(page.getByText("Nuevo", { exact: true })).toHaveCount(0);

  // 4. Guardar como cliente: la hoja viene con nombre y teléfono; el pedido queda vinculado.
  await page.locator('a[href^="/pedidos/"]', { hasText: "#0022" }).click();
  await page.getByRole("button", { name: "Guardar como cliente" }).click();
  await expect(page.getByLabel("Nombre")).toHaveValue("Ana Visitante");
  await expect(page.getByLabel("Teléfono")).toHaveValue("+50577001122");
  await page.getByRole("button", { name: "Guardar cliente" }).click();
  await expect(page.getByText("Cliente Ana Visitante guardado")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ana Visitante" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Guardar como cliente" }),
  ).toHaveCount(0);
  // La presentación se conservó al vincular.
  await expect(page.getByText(/2 docenas \(24 u\.\) ×/)).toBeVisible();

  // 5. Cotizar: se precarga el cliente y se avisa de lo que no alcanza en stock.
  await page.getByRole("link", { name: "Armar cotización" }).click();
  await expect(page.getByText(/Cotizando la consulta #0022/)).toBeVisible();
  await expect(page.getByText(/pidió 24, hay \d+/)).toBeVisible();
  await expect(page.getByText("Ana Visitante").first()).toBeVisible();

  expect(errors).toEqual([]);
});

test("un cliente que ya existe con ese teléfono se vincula sin duplicarlo", async ({
  page,
}) => {
  // El teléfono de la primera clienta del seed.
  await page.goto("/clientes");
  await page.locator('a[href^="/clientes/"]').first().click();
  await expect(page).toHaveURL(/\/clientes\/.+/);
  const name =
    (await page.getByRole("heading", { level: 1 }).textContent()) ?? "";
  const phone = (await page.getByText(/\+505/).first().textContent())?.match(
    /\+505[\d\s-]+/,
  )?.[0];
  if (!phone) throw new Error("no se leyó el teléfono del cliente");

  await page.goto("/c/tienda-demo");
  await page.locator("ul li button:not([disabled])").first().click();
  const sheet = page.getByRole("dialog");
  if (
    (await sheet.getByRole("button", { name: "Elige una talla" }).count()) > 0
  ) {
    await sheet
      .locator("fieldset", { hasText: "Talla" })
      .locator("button:not([disabled])")
      .first()
      .click();
  }
  await sheet.getByRole("button", { name: "Agregar a mi selección" }).click();
  await page.getByRole("button", { name: /Ver mi selección/ }).click();
  await page.getByLabel("Tu nombre").fill("Otro Nombre");
  await page.getByLabel("Tu teléfono (WhatsApp)").fill(phone.trim());
  await page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(page.getByText(/solicitud #0022/)).toBeVisible();

  // Ya está vinculada por teléfono: en la lista sale con el nombre del cliente.
  await page.goto("/pedidos?estado=pregunto");
  const card = page.locator('a[href^="/pedidos/"]', { hasText: "#0022" });
  await expect(card).toContainText(name.trim());
  await card.click();
  await expect(
    page.getByRole("button", { name: "Guardar como cliente" }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Vincular con/ })).toHaveCount(
    0,
  );
});

test("Ajustes: activar el catálogo, editar el link y abrirlo; Inicio deja de contar al abrir", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // Inicio: catálogo activo en el seed y sin solicitudes nuevas.
  await page.goto("/");
  const home = page.getByRole("region", { name: "Solicitudes del catálogo" });
  await expect(home).toContainText("Sin solicitudes nuevas");

  await page.goto("/ajustes");
  const link = page.getByLabel("Link de tu catálogo");
  await expect(link).toHaveValue("tienda-demo");

  // Un link reservado se rechaza y no guarda.
  await link.fill("pedidos");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Ese nombre no está disponible")).toBeVisible();

  // Link válido: se guarda y aparece el link completo.
  await link.fill("mi-tienda");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Ajustes guardados")).toBeVisible();
  await expect(page.getByText(/^https?:\/\/.*\/c\/mi-tienda$/)).toBeVisible();
  const open = page.getByRole("link", { name: "Abrir" });
  await expect(open).toHaveAttribute("href", /\/c\/mi-tienda$/);

  // El link viejo ya no abre; el nuevo sí.
  await page.goto("/c/mi-tienda");
  await expect(
    page.getByRole("heading", { name: "Casa Urbana" }),
  ).toBeVisible();

  // Apagado: el link desaparece de Ajustes.
  await page.goto("/ajustes");
  await page.getByLabel("Mostrar mi catálogo a clientes con un link").uncheck();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Ajustes guardados")).toBeVisible();
  await expect(open).toHaveCount(0);
  expect(errors).toEqual([]);
});
