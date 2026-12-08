import { describe, expect, it } from "vitest";
import { describeError, isStaleBundleError } from "./errors";

describe("pantalla de error global", () => {
  it.each([
    "Failed to fetch dynamically imported module: https://x/assets/Page-abc.js",
    "error loading dynamically imported module",
    "Importing a module script failed.",
    "Loading chunk 12 failed.",
  ])("«%s» es un archivo viejo tras desplegar", (message) => {
    expect(isStaleBundleError(new TypeError(message))).toBe(true);
    expect(describeError(new Error(message))).toMatchObject({
      stale: true,
      title: "Hay una versión nueva",
    });
  });

  it("un error común no se confunde con uno de versión y no muestra detalles técnicos", () => {
    const view = describeError(
      new Error("Cannot read properties of undefined"),
    );
    expect(view.stale).toBe(false);
    expect(view.title).toBe("Algo salió mal");
    expect(JSON.stringify(view)).not.toContain("undefined");
  });

  it("404 de ruta", () => {
    expect(describeError({ status: 404, statusText: "Not Found" }).title).toBe(
      "No encontramos esa página",
    );
  });

  it("valores raros no revientan", () => {
    for (const v of [null, undefined, 42, "texto", {}]) {
      expect(() => describeError(v)).not.toThrow();
    }
    expect(isStaleBundleError("Loading chunk 3 failed")).toBe(true);
  });
});
