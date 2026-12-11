import { expect, type Page, test } from "@playwright/test";

/** 11.5 · Usuarios y permisos e historial (modo demo, una cuenta por rol). */

const role = (page: Page) => page.getByLabel("Entrar como (demo)");

test("dueña invita, comparte instrucciones y revoca", async ({ page }) => {
  await page.goto("/admin/usuarios");
  await expect(page.getByText("duena@demo.local")).toBeVisible();
  await page.getByRole("button", { name: "Invitar persona" }).click();
  await page.getByLabel("Correo").fill("Nueva@Test.dev");
  await page.getByLabel(/Administra catálogo/).check();
  await page.getByRole("button", { name: "Invitar", exact: true }).click();
  await expect(page.getByText("Invitación registrada")).toBeVisible();
  await expect(page.getByRole("button", { name: /WhatsApp/ })).toBeVisible();
  await page.getByRole("button", { name: "Listo" }).click();

  const pending = page.getByRole("button", { name: /nueva@test\.dev/ });
  await expect(pending).toContainText("Administra catálogo");
  await pending.click();
  await page.getByRole("button", { name: "Revocar invitación" }).click();
  await expect(page.getByText("Invitación revocada")).toBeVisible();
  await expect(page.getByText("nueva@test.dev")).toHaveCount(0);

  // Un correo que ya es parte de la tienda.
  await page.getByRole("button", { name: "Invitar persona" }).click();
  await page.getByLabel("Correo").fill("ventas@demo.local");
  await page.getByRole("button", { name: "Invitar", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Ese correo ya es parte de la tienda",
  );
});

test("la dueña no puede cambiar su propio acceso", async ({ page }) => {
  await page.goto("/admin/usuarios");
  await expect(page.getByText("(tú)")).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: /Administrar acceso de duena@demo\.local/,
    }),
  ).toHaveCount(0);
});

test("suspender: la vendedora ve 'Acceso suspendido'; reactivar le devuelve el acceso", async ({
  page,
}) => {
  await page.goto("/admin/usuarios");
  await page
    .getByRole("button", { name: "Administrar acceso de ventas@demo.local" })
    .click();
  await page.getByRole("button", { name: "Suspender acceso" }).click();
  await expect(page.getByText("Acceso suspendido").first()).toBeVisible();

  await role(page).selectOption("seller");
  await expect(
    page.getByRole("heading", { name: "Acceso suspendido" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Volver a entrar como dueña (demo)" })
    .click();

  await page.goto("/admin/usuarios");
  await page
    .getByRole("button", { name: "Administrar acceso de ventas@demo.local" })
    .click();
  await page.getByRole("button", { name: "Reactivar acceso" }).click();
  await expect(page.getByText("Acceso reactivado")).toBeVisible();
  await role(page).selectOption("seller");
  // Sigue en Usuarios, que no es de su rol; al ir a Inicio ya entra.
  await expect(
    page.getByRole("heading", { name: "No tienes permiso para ver esto" }),
  ).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("Ventas de hoy").first()).toBeVisible();
});

test("cambiar rol: la vendedora pasa a administrar catálogo", async ({
  page,
}) => {
  await page.goto("/admin/usuarios");
  await page
    .getByRole("button", { name: "Administrar acceso de ventas@demo.local" })
    .click();
  await page.getByLabel(/Administra catálogo/).click();
  await expect(page.getByText("Ahora es Administra catálogo")).toBeVisible();
  // Con la cuenta de ventas ya ve el panel.
  await role(page).selectOption("seller");
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Administración" }),
  ).toBeVisible();
});

test("historial: ajuste de stock de la administradora de catálogo, visto por la dueña", async ({
  page,
}) => {
  await page.goto("/");
  await role(page).selectOption("catalog_manager");
  await page.goto("/catalogo");
  await page.locator("ul.grid a").first().click();
  await page
    .getByRole("button", { name: /en stock\. Ajustar/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Aumentar" }).click();
  await page.getByRole("button", { name: "Guardar stock" }).click();
  await expect(
    page.getByRole("button", { name: "Guardar stock" }),
  ).toBeHidden();

  // La administradora de catálogo no ve el historial.
  await page.goto("/admin/historial");
  await expect(
    page.getByRole("heading", { name: "No tienes permiso para ver esto" }),
  ).toBeVisible();

  await role(page).selectOption("owner");
  await page.goto("/admin/historial");
  const row = page.getByRole("listitem").filter({ hasText: "Ajustó el stock" });
  await expect(row.first()).toContainText("catalogo@demo.local");
  await page.getByRole("button", { name: "Personal" }).click();
  await expect(page.getByText("Ajustó el stock")).toHaveCount(0);
});
