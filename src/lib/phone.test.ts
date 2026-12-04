import { describe, expect, it } from "vitest";
import { normalizePhone, phoneDigits } from "./phone";

describe("normalizePhone", () => {
  it("número local con 0 inicial, espacios y guiones", () => {
    expect(normalizePhone("0414-123 4567")).toBe("+584141234567");
  });
  it("número local sin 0", () => {
    expect(normalizePhone("414 1234567")).toBe("+584141234567");
  });
  it("con código de país con y sin +", () => {
    expect(normalizePhone("+58 414 123 4567")).toBe("+584141234567");
    expect(normalizePhone("584141234567")).toBe("+584141234567");
    expect(normalizePhone("0058 414 1234567")).toBe("+584141234567");
  });
  it("otro país con +", () => {
    expect(normalizePhone("+1 (305) 555-0123")).toBe("+13055550123");
  });
  it("usa el código por defecto indicado", () => {
    expect(normalizePhone("300 123 4567", "57")).toBe("+573001234567");
  });
  it("inválidos → null", () => {
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
    expect(normalizePhone("12")).toBeNull();
    expect(normalizePhone("+12345678901234567890")).toBeNull();
  });
});

describe("phoneDigits", () => {
  it("extrae dígitos para wa.me", () => {
    expect(phoneDigits("+584141234567")).toBe("584141234567");
  });
});
