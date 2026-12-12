import { describe, expect, it } from "vitest";
import { can, PERMISSIONS, permissionsOf } from "./permissions";

describe("matriz de permisos (11.3)", () => {
  it("la dueña puede todo", () => {
    for (const p of PERMISSIONS) expect(can("owner", p)).toBe(true);
  });

  it("la administradora de catálogo: catálogo y panel, nada más", () => {
    expect(permissionsOf("catalog_manager").sort()).toEqual([
      "admin.view",
      "catalog.manage",
    ]);
    expect(can("catalog_manager", "settings.manage")).toBe(false);
    expect(can("catalog_manager", "staff.manage")).toBe(false);
    expect(can("catalog_manager", "activity.view")).toBe(false);
  });

  it("la vendedora no tiene permisos especiales", () => {
    for (const p of PERMISSIONS) expect(can("seller", p)).toBe(false);
  });

  it("sin rol (sin sesión o sin tienda) no puede nada", () => {
    expect(can(null, "catalog.manage")).toBe(false);
    expect(can(undefined, "admin.view")).toBe(false);
  });
});
