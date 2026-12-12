import { expect, type Page, test } from "@playwright/test";

/**
 * Revisión móvil automática (390×844): sin scroll horizontal, áreas táctiles ≥ 44 px,
 * campos con etiqueta, foco visible y sin errores de consola en cada pantalla.
 */

const MIN_TAP = 44;

const SCREENS = [
  { name: "Inicio", path: "/", ready: "Ventas de hoy" },
  { name: "Catálogo", path: "/catalogo", ready: "Catálogo" },
  { name: "Cotizar", path: "/cotizar", ready: "Agregar prenda" },
  { name: "Pedidos", path: "/pedidos", ready: "Pedidos" },
  { name: "Clientes", path: "/clientes", ready: "Clientes" },
  { name: "Ajustes", path: "/ajustes", ready: "Datos de pago" },
  { name: "Administración", path: "/admin", ready: "Ventas de hoy" },
  {
    name: "Categorías",
    path: "/admin/categorias",
    ready: "Categorías y variantes",
  },
  { name: "Usuarios", path: "/admin/usuarios", ready: "Personas con acceso" },
  {
    name: "Historial",
    path: "/admin/historial",
    ready: "Historial de actividad",
  },
] as const;

/** Elementos táctiles visibles que miden menos de 44 px en alto o ancho. */
async function smallTargets(page: Page) {
  return page.evaluate((min) => {
    const selector =
      "a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=tab]";
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      // Un interruptor dentro de un <label> se toca por toda la etiqueta.
      const r = (el.closest("label") ?? el).getBoundingClientRect();
      const style = getComputedStyle(el);
      if (r.width === 0 || r.height === 0) continue;
      if (style.visibility === "hidden" || style.display === "none") continue;
      if (el.closest("[aria-hidden=true]")) continue;
      // Enlaces dentro de texto corrido no se miden (WCAG: excepción "en línea").
      if (el.tagName === "A" && style.display === "inline") continue;
      if (r.height < min || r.width < min) {
        const label =
          el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30);
        bad.push(
          `${el.tagName.toLowerCase()} "${label}" ${Math.round(r.width)}×${Math.round(r.height)}`,
        );
      }
    }
    return bad;
  }, MIN_TAP);
}

async function unlabeledFields(page: Page) {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLInputElement>(
        "input:not([type=hidden]), select, textarea",
      ),
    ]
      .filter((el) => {
        if (el.getAttribute("aria-label") || el.getAttribute("aria-labelledby"))
          return false;
        return !(el.labels && el.labels.length > 0);
      })
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}[placeholder="${el.getAttribute("placeholder") ?? ""}"]`,
      ),
  );
}

async function audit(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, "scroll horizontal").toBeLessThanOrEqual(0);
  expect(await smallTargets(page), "áreas táctiles < 44 px").toEqual([]);
  expect(await unlabeledFields(page), "campos sin etiqueta").toEqual([]);
}

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
}

for (const screen of SCREENS) {
  test(`móvil · ${screen.name}`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(screen.path);
    // Solo texto visible: el selector de rol del demo tiene "Administra catálogo".
    await expect(
      page.getByText(screen.ready).filter({ visible: true }).first(),
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    await audit(page);

    // Teclado: el primer Tab llega a un elemento con indicador de foco visible.
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      return {
        outline:
          s.outlineStyle !== "none" && Number.parseFloat(s.outlineWidth) > 0,
        shadow: s.boxShadow !== "none",
      };
    });
    expect(focus, "algo recibe el foco con Tab").not.toBeNull();
    expect(focus?.outline || focus?.shadow, "foco visible").toBe(true);

    expect(errors).toEqual([]);
  });
}

const DETAILS = [
  {
    name: "Detalle de prenda",
    path: "/catalogo/prd_jean",
    ready: "Jean mom fit",
  },
  { name: "Detalle de pedido", path: "/pedidos/ord_08", ready: "Pedido #0008" },
  {
    name: "Ficha de cliente",
    path: "/clientes/cus_01",
    ready: "María José Calero",
  },
  { name: "Nueva prenda", path: "/catalogo/nuevo", ready: "Nueva prenda" },
] as const;

for (const d of DETAILS) {
  test(`móvil · ${d.name}`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(d.path);
    await expect(page.getByText(d.ready).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await audit(page);
    expect(errors).toEqual([]);
  });
}

test("móvil · hojas inferiores (consulta, cliente, guardar, abono)", async ({
  page,
}) => {
  const errors = trackErrors(page);

  await page.goto("/pedidos");
  await page.getByRole("button", { name: "Registrar consulta" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await audit(page);
  await page
    .locator("[role=dialog] ul button", { hasText: "Hoodie urbano" })
    .first()
    .click();
  await expect(page.getByText("Toca la talla")).toBeVisible();
  await audit(page);

  await page.goto("/");
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await audit(page);

  await page.goto("/pedidos/ord_08");
  await page.getByRole("button", { name: "Registrar abono" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await audit(page);

  await page.goto("/cotizar");
  await page
    .locator("ul button", { hasText: "Camisa de cuadros" })
    .first()
    .click();
  await page
    .locator('[role=dialog] button[aria-label*="quedan"]:not([disabled])')
    .first()
    .click();
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await audit(page);

  expect(errors).toEqual([]);
});

test("móvil · acceso suspendido (11.3)", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/admin/usuarios");
  await page
    .getByRole("button", { name: "Administrar acceso de ventas@demo.local" })
    .click();
  await page.getByRole("button", { name: "Suspender acceso" }).click();
  await expect(page.getByText("Acceso suspendido").first()).toBeVisible();
  await page.getByLabel("Entrar como (demo)").selectOption("seller");
  await expect(
    page.getByRole("heading", { name: "Acceso suspendido" }),
  ).toBeVisible();
  await audit(page);
  expect(errors).toEqual([]);
});
