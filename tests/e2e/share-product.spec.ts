import { expect, type Page, test } from "@playwright/test";

/**
 * 10.1 · Compartir la foto de la prenda. `navigator.share` se simula (en el navegador de
 * pruebas no existe la hoja del celular); un celular real se prueba a mano.
 */

type Shared = {
  text?: string;
  files: { name: string; type: string; size: number }[];
};

async function stubShare(
  page: Page,
  { files, share = true }: { files: boolean; share?: boolean },
) {
  await page.addInitScript(
    ({ files, share }) => {
      const w = window as unknown as {
        __shared: unknown[];
        __opened: string[];
      };
      w.__shared = [];
      w.__opened = [];
      window.open = ((url: string) => {
        w.__opened.push(String(url));
        return null;
      }) as typeof window.open;
      if (!share) {
        Object.defineProperty(navigator, "share", { value: undefined });
        Object.defineProperty(navigator, "canShare", { value: undefined });
        return;
      }
      Object.defineProperty(navigator, "canShare", {
        value: (d: ShareData) => files || !d.files,
        configurable: true,
      });
      Object.defineProperty(navigator, "share", {
        value: async (d: ShareData) => {
          w.__shared.push({
            text: d.text,
            files: (d.files ?? []).map((f) => ({
              name: f.name,
              type: f.type,
              size: f.size,
            })),
          });
        },
        configurable: true,
      });
    },
    { files, share },
  );
}

async function openFirstProduct(page: Page) {
  await page.goto("/catalogo");
  await page
    .locator('a[href^="/catalogo/"]:not([href$="/nuevo"])')
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Compartir prenda" }),
  ).toBeVisible();
  // La foto se precarga al abrir: esperar a que termine la red.
  await page.waitForLoadState("networkidle");
}

const shared = (page: Page) =>
  page.evaluate(() => (window as unknown as { __shared: Shared[] }).__shared);

test("compartir: entrega la foto y el mensaje con tallas en stock, sin precio mayorista", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await stubShare(page, { files: true });
  await openFirstProduct(page);

  await page.getByRole("button", { name: "Compartir prenda" }).click();
  await expect.poll(async () => (await shared(page)).length).toBe(1);
  const [sent] = await shared(page);
  expect(sent?.files).toHaveLength(1);
  expect(sent?.files[0]?.type).toMatch(/^image\//);
  expect(sent?.files[0]?.size).toBeGreaterThan(0);
  expect(sent?.text).toContain("Mira esta prenda de Casa Urbana");
  expect(sent?.text).toMatch(/\* · C\$\d/);
  expect(sent?.text).not.toMatch(/mayorista|stock/i);
  // Sin aviso: todo salió bien.
  await expect(page.getByText(/solo el texto/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("compartir: con una clienta elegida en el cotizador el mensaje la saluda", async ({
  page,
}) => {
  await stubShare(page, { files: true });
  await page.goto("/clientes");
  await page.locator('a[href^="/clientes/"]').first().click();
  const cotizar = page.locator('a[href^="/cotizar?cliente="]').first();
  await expect(cotizar).toBeVisible();
  const name = (
    (await page.getByRole("heading", { level: 1 }).textContent()) ?? ""
  ).trim();
  await cotizar.click();
  await expect(page).toHaveURL(/\/cotizar/);
  // Esperar a que el cotizador cargue a la clienta en el borrador.
  await expect(page.getByText(name).first()).toBeVisible();
  // Navegación dentro de la app: el borrador del cotizador (con la clienta) sigue en memoria.
  await page.getByRole("link", { name: "Catálogo" }).click();
  await page
    .locator('a[href^="/catalogo/"]:not([href$="/nuevo"])')
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Compartir prenda" }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Compartir prenda" }).click();
  await expect.poll(async () => (await shared(page)).length).toBe(1);
  const [sent] = await shared(page);
  expect(sent?.text).toContain(`Hola ${name.split(/\s+/)[0]} 👋`);
});

test("compartir: si el navegador no comparte archivos, va solo el texto y se avisa", async ({
  page,
}) => {
  await stubShare(page, { files: false });
  await openFirstProduct(page);
  await page.getByRole("button", { name: "Compartir prenda" }).click();
  await expect.poll(async () => (await shared(page)).length).toBe(1);
  const [sent] = await shared(page);
  expect(sent?.files).toEqual([]);
  expect(sent?.text).toContain("Mira esta prenda");
  await expect(
    page.getByText("No se pudo adjuntar la foto: se compartió solo el texto"),
  ).toBeVisible();
});

test("compartir: sin hoja de compartir abre WhatsApp con el texto", async ({
  page,
}) => {
  await stubShare(page, { files: false, share: false });
  await openFirstProduct(page);
  await page.getByRole("button", { name: "Compartir prenda" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __opened: string[] }).__opened,
      ),
    )
    .toHaveLength(1);
  const [url] = await page.evaluate(
    () => (window as unknown as { __opened: string[] }).__opened,
  );
  expect(url).toMatch(/^https:\/\/wa\.me\/\?text=/);
  expect(decodeURIComponent(url ?? "")).toContain("Mira esta prenda");
});
