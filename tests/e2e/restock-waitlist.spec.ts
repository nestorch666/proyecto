import { expect, type Page, test } from "@playwright/test";

/** 10.2a · Lista de espera: consultas por una talla agotada y aviso al reponerla. */

async function stubOpen(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    window.open = ((url: string) => {
      w.__opened.push(String(url));
      return null;
    }) as typeof window.open;
  });
}

async function askForJeanNegro30(page: Page) {
  await page.goto("/pedidos");
  await page.getByRole("button", { name: "Registrar consulta" }).click();
  await page.getByPlaceholder("Buscar la prenda consultada").fill("Jean");
  await page.getByRole("button", { name: /Jean/ }).first().click();
  await page.getByRole("button", { name: "Negro talla 30, agotada" }).click();
  await expect(page.getByText(/Consulta #\d+ registrada/)).toBeVisible();
}

test("lista de espera: al reponer se avisa a quienes esperaban; ya no aparecen con stock", async ({
  page,
}) => {
  await stubOpen(page);
  await askForJeanNegro30(page);
  await askForJeanNegro30(page);

  await page.goto("/catalogo");
  await page.getByRole("link", { name: /Jean/ }).first().click();
  await expect(page.getByText("Esperando reposición")).toBeVisible();
  await expect(page.getByText("2 personas")).toBeVisible();

  // Reponer: la hoja de aviso se abre sola.
  await page
    .getByRole("button", { name: "Negro talla 30: 0 en stock. Ajustar" })
    .click();
  await page.getByRole("button", { name: "Aumentar" }).click();
  await page.getByRole("button", { name: "Guardar stock" }).click();
  const sheet = page.getByRole("dialog", { name: /Volvió la 30 Negro/ });
  await expect(sheet).toBeVisible();

  // Una persona sin teléfono: solo "Ya avisé". Se marcan las dos.
  await expect(sheet.getByRole("button", { name: "Ya avisé" })).toHaveCount(2);
  await sheet.getByRole("button", { name: "Ya avisé" }).first().click();
  await expect(sheet.getByRole("button", { name: "Ya avisé" })).toHaveCount(1);
  await sheet.getByRole("button", { name: "Ya avisé" }).click();
  await expect(sheet.getByText("Ya avisaste a todas")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Esperando reposición")).toHaveCount(0);
});
