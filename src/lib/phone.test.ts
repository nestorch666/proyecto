import { describe, expect, it } from "vitest";
import { normalizePhone, phoneDigits } from "./phone";

describe("normalizePhone", () => {
  it("número local usa 505 (Nicaragua) por defecto", () => {
    expect(normalizePhone("8888-7766")).toBe("+50588887766");
    expect(normalizePhone("0888 87766")).toBe("+50588887766");
  });
  it("con código 505 con y sin +", () => {
    expect(normalizePhone("+505 8888 7766")).toBe("+50588887766");
    expect(normalizePhone("50588887766")).toBe("+50588887766");
    expect(normalizePhone("00505 8888 7766")).toBe("+50588887766");
  });
  it("código de país explícito (Venezuela)", () => {
    expect(normalizePhone("0414-123 4567", "58")).toBe("+584141234567");
    expect(normalizePhone("+58 414 123 4567")).toBe("+584141234567");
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
