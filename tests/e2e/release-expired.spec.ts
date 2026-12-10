import { expect, type Page, test } from "@playwright/test";

/** 10.4 · Liberar apartados vencidos. El seed trae un apartado vencido con abono. */

async function stockOf(page: Page, product: string): Promise<number> {
  await page.goto("/catalogo");
  const card = page.locator('a[href^="/catalogo/"]', { hasText: product });
  const text = (await card.first().textContent()) ?? "";
  const match = text.match(/(\d+)\s+(?:en stock|uds|unidades)/i);
  if (!match) throw new Error(`No se leyó el stock de ${product}: ${text}`);
  return Number(match[1]);
}

test("liberar vencidos: el apartado con abono pide segunda confirmación y el stock vuelve", async ({
  page,
}) => {
  const blusa0 = await stockOf(page, "Blusa de lino");
  const vestido0 = await stockOf(page, "Vestido");

  // Inicio ofrece el acceso en "Apartados por vencer".
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: /^Liberar vencidos \(1\)/ }),
  ).toBeVisible();

  await page.goto("/pedidos?estado=apartado");
  await page.getByRole("button", { name: /^Liberar vencidos \(1\)/ }).click();
  const sheet = page.getByRole("dialog", {
    name: "Liberar apartados vencidos",
  });
  await expect(sheet).toBeVisible();

  // Con abono: aparece marcado como tal y NO seleccionado.
  await expect(sheet.getByText(/Abonó/)).toBeVisible();
  const box = sheet.getByRole("checkbox");
  await expect(box).not.toBeChecked();
  await expect(sheet.getByRole("button", { name: "Liberar 0" })).toBeDisabled();
  await expect(
    sheet.getByText("No hay apartados seleccionados."),
  ).toBeVisible();

  await box.check();
  await expect(sheet.getByText(/Vuelven 6 prendas al stock/)).toBeVisible();
  await sheet.getByRole("button", { name: "Liberar 1" }).click();

  // Segunda confirmación: todavía no se canceló nada.
  await expect(sheet.getByRole("alert")).toContainText("dinero cobrado");
  await expect(page.getByText("Liberados 1")).toHaveCount(0);
  await sheet
    .getByRole("button", { name: /Sí, liberar 1 con dinero cobrado/ })
    .click();

  await expect(page.getByText("Liberados 1")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Liberar vencidos/ }),
  ).toHaveCount(0);

  expect(await stockOf(page, "Blusa de lino")).toBe(blusa0 + 4);
  expect(await stockOf(page, "Vestido")).toBe(vestido0 + 2);
});

test("liberar vencidos: se puede cerrar la hoja sin cancelar nada", async ({
  page,
}) => {
  await page.goto("/pedidos?estado=apartado");
  await page.getByRole("button", { name: /^Liberar vencidos/ }).click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Liberar apartados vencidos" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^Liberar vencidos \(1\)/ }),
  ).toBeVisible();
});
