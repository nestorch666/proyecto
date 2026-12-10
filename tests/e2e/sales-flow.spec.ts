import { expect, type Locator, type Page, test } from "@playwright/test";

/** Cada test parte del seed: el mock persiste en localStorage, que es nuevo por contexto. */

let touches = 0;
async function tap(target: Locator) {
  touches += 1;
  await target.click();
}

async function stockOf(page: Page, product: string): Promise<number> {
  await page.goto("/catalogo");
  const card = page.locator('a[href^="/catalogo/"]', { hasText: product });
  const text = (await card.first().textContent()) ?? "";
  const match = text.match(/(\d+)\s+(?:en stock|uds|unidades)/i);
  if (!match) throw new Error(`No se leyó el stock de ${product}: ${text}`);
  return Number(match[1]);
}

const pickProduct = async (page: Page, name: string) => {
  await tap(page.locator("ul button", { hasText: name }).first());
  await tap(
    page
      .locator('[role=dialog] button[aria-label*="quedan"]:not([disabled])')
      .first(),
  );
};

test("flujo de venta: cliente → cotizar → apartar → abonar → entregar → panel", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // El seed pone ventas "de hoy" unas horas atrás: de madrugada caerían en el día anterior.
  // Se fija el reloj del navegador a mediodía para que la prueba no dependa de la hora.
  const noon = new Date();
  noon.setHours(12, 0, 0, 0);
  await page.clock.install({ time: noon });

  const camisa0 = await stockOf(page, "Camisa de cuadros");
  const falda0 = await stockOf(page, "Falda cargo");

  // 1. Crear cliente desde Inicio
  await page.goto("/");
  await expect(page.getByText("Ventas de hoy")).toBeVisible();
  const salesBefore = await page
    .locator('a[href="/pedidos?estado=entregado"]')
    .textContent();
  expect(salesBefore).toContain("1 venta");
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  await page.getByLabel("Nombre").fill("Ana Prueba");
  await page.getByLabel("Teléfono").fill("+505 8812 3456");
  await page.getByRole("button", { name: "Guardar cliente" }).click();
  await expect(page.getByText("Cliente Ana Prueba guardado")).toBeVisible();

  // 2. Cotizar 2 prendas a un cliente existente y abrir el mensaje de WhatsApp.
  //    Meta del producto: ≤ 8 toques (sin contar entrar a Cotizar desde la barra).
  await page.getByRole("link", { name: "Cotizar", exact: true }).last().click();
  touches = 0;
  await tap(page.getByRole("button", { name: /Elegir cliente/ }));
  await tap(page.locator("[role=dialog] ul button", { hasText: "Ana Prueba" }));
  await pickProduct(page, "Camisa de cuadros");
  await pickProduct(page, "Falda cargo");
  await expect(page.getByText("Prendas (2)")).toBeVisible();
  await tap(page.getByRole("button", { name: "Enviar por WhatsApp" }));
  const link = page.getByRole("link", { name: /Abrir WhatsApp/ });
  await expect(link).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/50588123456\?text=/,
  );
  touches += 1; // el toque en "Abrir WhatsApp" (abre otra pestaña; no se hace clic aquí)
  expect(
    touches,
    `toques para cotizar y enviar: ${touches}`,
  ).toBeLessThanOrEqual(8);
  await page.keyboard.press("Escape");

  // 3. Apartar con abono
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.getByRole("button", { name: "Apartar", exact: true }).click();
  await page.getByLabel("Abono inicial (opcional)").fill("100");
  await page.getByRole("button", { name: "Confirmar apartado" }).click();
  await page.waitForURL(/\/pedidos\/.+/);
  const detail = page.locator("article");
  await expect(
    detail.getByRole("heading", { name: "Pedido #0022" }),
  ).toBeVisible();
  await expect(
    detail.getByText("Apartado", { exact: true }).first(),
  ).toBeVisible();
  await expect(detail.getByText(/Pagado\s*C\$100\.00/)).toBeVisible();

  // 4. Abonar el saldo completo
  await page.getByRole("button", { name: "Registrar abono" }).click();
  await page.getByRole("button", { name: "Pagar todo el saldo" }).click();
  await page.getByRole("button", { name: "Registrar abono" }).last().click();
  await expect(page.getByText("Pago completo")).toBeVisible();

  // 5. Entregar
  await page.getByRole("button", { name: "Marcar como entregado" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Mover a Entregado" })
    .click();
  await expect(
    detail.getByText("Entregado", { exact: true }).first(),
  ).toBeVisible();
  await expect(detail.getByText(/Saldo\s*C\$0\.00/)).toBeVisible();

  // 6. Panel: la venta cuenta hoy y el stock bajó una unidad por prenda
  await page.getByRole("link", { name: "Inicio" }).click();
  await expect(
    page.locator('a[href="/pedidos?estado=entregado"]'),
  ).toContainText("2 ventas");
  expect(await stockOf(page, "Camisa de cuadros")).toBe(camisa0 - 1);
  expect(await stockOf(page, "Falda cargo")).toBe(falda0 - 1);

  expect(errors).toEqual([]);
});

test("consulta rápida en 3 toques y cotización sobre el mismo pedido", async ({
  page,
}) => {
  await page.goto("/pedidos?estado=pregunto");
  await expect(page.getByRole("tab", { name: /Preguntó/ })).toBeVisible();
  const inquiryCount = async () => {
    const text =
      (await page.getByRole("tab", { name: /Preguntó/ }).textContent()) ?? "";
    return Number(text.match(/Preguntó\s*(\d+)/)?.[1] ?? Number.NaN);
  };
  await expect.poll(inquiryCount).not.toBeNaN();
  const inquiries0 = await inquiryCount();

  touches = 0;
  await tap(page.getByRole("button", { name: "Registrar consulta" }));
  await tap(
    page
      .locator("[role=dialog] ul button", { hasText: "Hoodie urbano" })
      .first(),
  );
  await tap(
    page.locator('[role=dialog] button[aria-label*="agotada"]').first(),
  );
  expect(touches).toBe(3);
  await expect(page.getByText("Consulta #0022 registrada")).toBeVisible();
  await expect.poll(inquiryCount).toBe(inquiries0 + 1);

  // Armar cotización: se actualiza el mismo pedido (mismo número), no se duplica.
  await page.locator('a[href^="/pedidos/"]').first().click();
  await page.getByRole("link", { name: "Armar cotización" }).click();
  await expect(page.getByText(/Cotizando la consulta #0022/)).toBeVisible();
  await page.goto("/pedidos?estado=pregunto");
  await expect(
    page.getByRole("button", { name: "Registrar consulta" }),
  ).toBeVisible();
});

test("crear un cliente desde Clientes: aparece en la lista y avisa del teléfono duplicado", async ({
  page,
}) => {
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Nuevo cliente" }).first().click();
  await page.getByRole("dialog").getByLabel("Nombre").fill("Zoe Nueva");
  await page.getByRole("dialog").getByLabel("Teléfono").fill("+505 8700 1111");
  await page.getByRole("button", { name: "Guardar cliente" }).click();
  await expect(page.getByText("Cliente Zoe Nueva guardado")).toBeVisible();
  await expect(page.locator("ul a", { hasText: "Zoe Nueva" })).toBeVisible();

  // Mismo teléfono: ofrece abrir al existente en vez de duplicar.
  await page.getByRole("button", { name: "Nuevo cliente" }).first().click();
  await page.getByRole("dialog").getByLabel("Nombre").fill("Otra Zoe");
  await page.getByRole("dialog").getByLabel("Teléfono").fill("+505 8700 1111");
  await page.getByRole("button", { name: "Guardar cliente" }).click();
  await expect(page.getByText("Ya existe: Zoe Nueva")).toBeVisible();
  await page.getByRole("button", { name: "Abrir", exact: true }).click();
  await expect(page).toHaveURL(/\/clientes\/.+/);
  await expect(page.getByRole("heading", { name: "Zoe Nueva" })).toBeVisible();
});

test("importar clientes y catálogo desde CSV: vista previa, omite repetidas y aparecen en las listas", async ({
  page,
}) => {
  await page.goto("/ajustes");
  await page.getByRole("button", { name: "Importar clientes" }).click();
  const csv = [
    "nombre;telefono",
    "Importada Uno;8700 2001",
    "Importada Dos;8700 2002",
    "Repetida;8700 2001",
    "Sin teléfono;",
  ].join("\n");
  await page.locator("input[type=file]").setInputFiles({
    name: "c.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await expect(page.getByTestId("import-preview").locator("dd")).toHaveText([
    "2",
    "1",
    "1",
  ]);
  await expect(page.getByText("Fila 5: Falta el teléfono.")).toBeVisible();
  await page.getByRole("button", { name: "Importar 2 filas" }).click();
  await expect(page.getByRole("status")).toContainText("Se crearon 2 clientes");
  await page.getByRole("button", { name: "Listo" }).click();

  await page.getByRole("button", { name: "Importar catálogo" }).click();
  const catalog = [
    "producto;categoria;precio;talla;color;stock",
    "Blusa Importada;Blusas;120,50;M;Rosa;4",
    "Blusa Importada;Blusas;120,50;L;Rosa;2",
  ].join("\n");
  await page.locator("input[type=file]").setInputFiles({
    name: "p.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(catalog),
  });
  await page.getByRole("button", { name: "Importar 2 filas" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Se crearon 1 productos y 2 variantes",
  );
  await page.getByRole("button", { name: "Listo" }).click();

  await page.goto("/clientes");
  await expect(
    page.locator("ul a", { hasText: "Importada Dos" }),
  ).toBeVisible();
  await page.goto("/catalogo");
  await expect(
    page.locator('a[href^="/catalogo/"]', { hasText: "Blusa Importada" }),
  ).toBeVisible();
});
