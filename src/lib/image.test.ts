import { describe, expect, it } from "vitest";
import { extensionFor, fitWithin } from "./image";

describe("fitWithin", () => {
  it("reduce el lado mayor a 1200 conservando la proporción", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1200, height: 900 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 900, height: 1200 });
  });
  it("no agranda las fotos pequeñas", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1200, 1200)).toEqual({ width: 1200, height: 1200 });
  });
  it("nunca devuelve 0 en una foto muy alargada", () => {
    expect(fitWithin(12000, 3)).toEqual({ width: 1200, height: 1 });
  });
  it("tamaño inválido → 0×0", () => {
    expect(fitWithin(0, 100)).toEqual({ width: 0, height: 0 });
  });
});

describe("extensionFor", () => {
  it("mapea el tipo a la extensión", () => {
    expect(extensionFor("image/webp")).toBe("webp");
    expect(extensionFor("image/png")).toBe("png");
    expect(extensionFor("image/jpeg")).toBe("jpg");
  });
});
