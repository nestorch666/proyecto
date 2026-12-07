import { describe, expect, it } from "vitest";
import {
  authErrorMessage,
  deviceTimezone,
  isCompleteOtp,
  isValidEmail,
  normalizeEmail,
  sanitizeOtp,
  storeErrorMessage,
  validateStoreName,
} from "./logic";

describe("correo", () => {
  it("normaliza espacios y mayúsculas", () => {
    expect(normalizeEmail("  Ana@Tienda.COM ")).toBe("ana@tienda.com");
  });
  it("valida formato básico", () => {
    expect(isValidEmail("ana@tienda.com")).toBe(true);
    expect(isValidEmail(" ana@tienda.com ")).toBe(true);
    for (const bad of [
      "",
      "ana",
      "ana@",
      "ana@tienda",
      "a b@c.com",
      "@c.com",
    ]) {
      expect(isValidEmail(bad), bad).toBe(false);
    }
  });
});

describe("código OTP", () => {
  it("deja solo dígitos y corta a 6", () => {
    expect(sanitizeOtp("123 456")).toBe("123456");
    expect(sanitizeOtp("12-34-56-78")).toBe("123456");
    expect(sanitizeOtp("abc")).toBe("");
  });
  it("completo solo con 6 dígitos", () => {
    expect(isCompleteOtp("123456")).toBe(true);
    expect(isCompleteOtp("12345")).toBe(false);
    expect(isCompleteOtp("12345a")).toBe(false);
  });
});

describe("nombre de tienda", () => {
  it("rechaza vacío y demasiado largo", () => {
    expect(validateStoreName("   ")).toBeDefined();
    expect(validateStoreName("x".repeat(81))).toBeDefined();
    expect(validateStoreName(" Moda Lupe ")).toBeUndefined();
  });
});

describe("mensajes de error", () => {
  it("traduce los errores de Auth", () => {
    expect(authErrorMessage({ status: 429 })).toMatch(/demasiados/);
    expect(
      authErrorMessage({ code: "otp_expired", message: "Token has expired" }),
    ).toMatch(/no es válido/);
    expect(authErrorMessage({ message: "Failed to fetch" })).toMatch(
      /conexión/,
    );
    expect(authErrorMessage({ message: "boom" })).toMatch(/Inténtalo/);
  });
  it("traduce los códigos de create_store", () => {
    expect(storeErrorMessage({ message: "already_has_store" })).toMatch(
      /ya tiene/,
    );
    expect(storeErrorMessage({ message: "invalid_input" })).toMatch(/Revisa/);
    expect(storeErrorMessage({ message: "x" })).toMatch(/No se pudo/);
  });
});

describe("zona horaria", () => {
  it("devuelve un identificador IANA", () => {
    expect(deviceTimezone()).toMatch(/^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+)*$/);
  });
});
