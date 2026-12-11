import { expect, type Page, test } from "@playwright/test";

/**
 * 11.3–11.4 · Permisos por rol en la app (modo demo: el selector de rol entra con la
 * cuenta de demo de cada rol). La base aplica lo mismo con RLS; aquí se prueba que la
 * app muestre solo lo que cada rol puede usar.
 */

async function enterAs(
  page: Page,
  role: "owner" | "catalog_manager" | "seller",
) {
  await page.goto("/");
  await page.getByLabel("Entrar como (demo)").selectOption(role);
  await expect(page.getByLabel("Entrar como (demo)")).toHaveValue(role);
}

test("demo: el rol elegido se recuerda al recargar", async ({ page }) => {
  await enterAs(page, "seller");
  await page.reload();
  await expect(page.getByLabel("Entrar como (demo)")).toHaveValue("seller");
});

test("vendedora: ve catálogo sin editar; sin Ajustes ni Administración", async ({
  page,
}) => {
  await enterAs(page, "seller");
  await expect(page.getByRole("link", { name: "Ajustes" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Administración" })).toHaveCount(
    0,
  );

  await page.getByRole("link", { name: "Catálogo" }).click();
  await expect(page.getByRole("heading", { name: "Catálogo" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Nueva prenda" })).toHaveCount(0);
  await page.locator("ul.grid a").first().click();
  await expect(page.getByRole("button", { name: "Editar prenda" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("switch", { name: /Publicada/ })).toHaveCount(0);
  // La matriz de stock es de solo lectura.
  await expect(
    page.getByRole("button", { name: /en stock\. Ajustar/ }),
  ).toHaveCount(0);
  await expect(page.getByText(/en stock$/).first()).toBeAttached();
  // Sí puede cotizar.
  await expect(
    page.getByRole("button", { name: "Cotizar esta prenda" }),
  ).toBeVisible();

  // Entrar por URL tampoco muestra las pantallas.
  for (const path of [
    "/ajustes",
    "/admin",
    "/catalogo/nuevo",
    "/admin/categorias",
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: "No tienes permiso para ver esto" }),
    ).toBeVisible();
  }

  // Clientes: puede importar (11.4).
  await page.goto("/clientes");
  await expect(
    page.getByRole("button", { name: "Importar clientes desde CSV" }),
  ).toBeVisible();
});

test("administradora de catálogo: panel y catálogo, sin Ajustes", async ({
  page,
}) => {
  await enterAs(page, "catalog_manager");
  await expect(page.getByRole("link", { name: "Ajustes" })).toHaveCount(0);
  await page.getByRole("link", { name: "Administración" }).click();
  await expect(
    page.getByRole("heading", { name: "Administración" }),
  ).toBeVisible();
  await expect(page.getByText("Catálogo público")).toHaveCount(0);
  await page.goto("/ajustes");
  await expect(
    page.getByRole("heading", { name: "No tienes permiso para ver esto" }),
  ).toBeVisible();
});

test("dueña: ocultar una prenda, verla en Ocultas desde el panel y publicarla", async ({
  page,
}) => {
  await page.goto("/catalogo");
  const first = page.locator("ul.grid a").first();
  const name =
    (await first.locator("h3, p").first().textContent())?.trim() ?? "";
  await first.click();
  const sw = page.getByRole("switch", { name: /Publicada en el catálogo/ });
  await expect(sw).toBeChecked();
  await sw.click();
  await expect(page.getByText("Prenda oculta del catálogo")).toBeVisible();
  await expect(sw).not.toBeChecked();

  await page.goto("/admin");
  await page.getByRole("link", { name: /Ocultas/ }).click();
  await expect(page).toHaveURL(/estado=hidden/);
  await expect(page.getByText("Viendo:")).toBeVisible();
  await expect(page.locator("ul.grid a")).toHaveCount(1);
  await expect(page.locator("ul.grid a").first()).toContainText(name);

  await page.locator("ul.grid a").first().click();
  await page.getByRole("switch", { name: /Publicada en el catálogo/ }).click();
  await expect(page.getByText("Prenda publicada en el catálogo")).toBeVisible();
});

test("dueña: renombrar una categoría cambia todas sus prendas", async ({
  page,
}) => {
  await page.goto("/admin/categorias");
  const row = page.locator("li").filter({ hasText: "publicada" }).first();
  const oldName = (await row.locator("p").first().textContent())?.trim() ?? "";
  await row.getByRole("button", { name: /Renombrar/ }).click();
  const input = page.getByLabel("Nuevo nombre");
  await input.fill("Renombrada E2E");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText(/movidas? a Renombrada E2E/)).toBeVisible();
  await expect(page.getByText("Renombrada E2E", { exact: true })).toBeVisible();
  await expect(page.getByText(oldName, { exact: true })).toHaveCount(0);
});
