import { expect, type Page, test } from "@playwright/test";

/**
 * 10.3 · Seguimiento. Los datos de demo son recientes, así que se adelanta el reloj del
 * navegador: así las compras y cotizaciones del seed quedan "viejas" sin tocar los datos.
 */

const DAY = 86_400_000;

async function openAfter(page: Page, days: number) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Inicio" })).toBeVisible();
  await page.clock.setFixedTime(new Date(Date.now() + days * DAY));
}

test("seguimiento: pasados 70 días aparecen inactivas y cotizaciones paradas, con mensaje de WhatsApp", async ({
  page,
}) => {
  await openAfter(page, 70);

  // Tarjeta en Inicio: se sale y se vuelve para que se calcule con el reloj nuevo.
  await page.getByRole("link", { name: "Catálogo" }).click();
  await page.getByRole("link", { name: "Inicio" }).click();
  const card = page.getByRole("region", { name: "Seguimiento" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("sin cerrar");
  await expect(card).toContainText("inactiva");
  await card.getByRole("link", { name: /sin cerrar/ }).click();

  await expect(page).toHaveURL(/\/seguimiento$/);
  await expect(
    page.getByRole("heading", { name: "Seguimiento" }),
  ).toBeVisible();

  // Pestaña "Sin cerrar": mensaje de la cotización.
  const staleLinks = page.getByRole("link", { name: /Escribir a / });
  await expect(staleLinks.first()).toBeVisible();
  const staleHref = await staleLinks.first().getAttribute("href");
  expect(decodeURIComponent(staleHref ?? "")).toContain("cotización");

  // Pestaña "Inactivas": mensaje de "hace tiempo".
  await page.getByRole("button", { name: /^Inactivas/ }).click();
  const inactiveLinks = page.getByRole("link", { name: /Escribir a / });
  await expect(inactiveLinks.first()).toBeVisible();
  const href = await inactiveLinks.first().getAttribute("href");
  expect(href).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
  expect(decodeURIComponent(href ?? "")).toContain("Hace tiempo no te vemos");
});

test("seguimiento: con los datos de hoy no hay nadie por seguir y la tarjeta no estorba", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Inicio" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Seguimiento" })).toHaveCount(
    0,
  );

  await page.goto("/seguimiento");
  await expect(page.getByText("Todo al día.")).toBeVisible();
  await page.getByRole("button", { name: /^Inactivas/ }).click();
  await expect(page.getByText("Ninguna clienta inactiva")).toBeVisible();
});
