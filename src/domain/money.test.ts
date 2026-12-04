import { describe, expect, it } from "vitest";
import {
  formatMoney,
  multiplyCents,
  percentOf,
  subtractFloor,
  sumCents,
  toCents,
} from "./money";

describe("toCents", () => {
  it("convierte decimales sin error de punto flotante", () => {
    expect(toCents(19.99)).toBe(1999);
    expect(toCents(1.005)).toBe(101);
    expect(toCents(0.1 + 0.2)).toBe(30);
  });
  it("acepta texto con coma decimal", () => {
    expect(toCents("12,50")).toBe(1250);
    expect(toCents(" 8 ")).toBe(800);
  });
  it("rechaza valores inválidos", () => {
    expect(() => toCents("abc")).toThrow(RangeError);
  });
});

describe("sumCents / multiplyCents / subtractFloor", () => {
  it("suma enteros exactamente", () => {
    expect(sumCents([1999, 1, 3333])).toBe(5333);
    expect(sumCents([])).toBe(0);
  });
  it("rechaza no enteros", () => {
    expect(() => sumCents([10.5])).toThrow(RangeError);
    expect(() => multiplyCents(1000, 1.5)).toThrow(RangeError);
  });
  it("multiplica por cantidad", () => {
    expect(multiplyCents(2599, 3)).toBe(7797);
  });
  it("el saldo no baja de 0", () => {
    expect(subtractFloor(1000, 400)).toBe(600);
    expect(subtractFloor(1000, 1500)).toBe(0);
  });
});

describe("percentOf", () => {
  it("calcula porcentajes redondeando al centavo", () => {
    expect(percentOf(10_000, 10)).toBe(1000);
    expect(percentOf(999, 10)).toBe(100); // 99.9
    expect(percentOf(1005, 10)).toBe(101); // 100.5 → arriba
    expect(percentOf(3333, 12.5)).toBe(417); // 416.625
  });
  it("0 % y 100 %", () => {
    expect(percentOf(1234, 0)).toBe(0);
    expect(percentOf(1234, 100)).toBe(1234);
  });
  it("no acumula error con porcentajes tipo 0.07", () => {
    expect(percentOf(10_000, 7)).toBe(700);
  });
});

describe("formatMoney", () => {
  it("formatea con moneda y locale", () => {
    const text = formatMoney(123_456, { currency: "USD", locale: "en-US" });
    expect(text).toBe("$1,234.56");
  });
  it("usa separadores de es", () => {
    const text = formatMoney(150_000, { currency: "EUR", locale: "es-ES" });
    expect(text.replace(/\s/g, " ")).toBe("1500,00 €");
  });
  it("formatea 0", () => {
    expect(formatMoney(0, { currency: "USD", locale: "en-US" })).toBe("$0.00");
  });
  it("rechaza floats", () => {
    expect(() => formatMoney(10.5)).toThrow(RangeError);
  });
});
