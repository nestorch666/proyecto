import { expect, test } from "@playwright/test";

/** 11.3 · Selector de rol del demo: entrar como otra cuenta y que se recuerde. */
test("demo: cambiar a vendedora y se recuerda al recargar", async ({
  page,
}) => {
  await page.goto("/");
  const role = page.getByLabel("Entrar como (demo)");
  await expect(role).toHaveValue("owner");
  await role.selectOption("seller");
  await expect(page.getByText("Ventas de hoy").first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Entrar como (demo)")).toHaveValue("seller");
  await page.getByLabel("Entrar como (demo)").selectOption("owner");
  await expect(page.getByLabel("Entrar como (demo)")).toHaveValue("owner");
});
