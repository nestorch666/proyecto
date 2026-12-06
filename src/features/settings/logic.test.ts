import { describe, expect, it } from "vitest";
import { StoreSettingsSchema } from "../../domain/schemas";
import { DEFAULT_WHATSAPP_TEMPLATE } from "../../domain/settings";
import {
  centsToInput,
  insertPlaceholder,
  localeForCurrency,
  previewTemplate,
  type SettingsForm,
  validateSettingsForm,
} from "./logic";

const form: SettingsForm = {
  storeName: "  Casa Urbana ",
  currency: "USD",
  locale: "es-NI",
  defaultDeliveryFee: "60,50",
  reservationDays: 7,
  whatsappTemplate: DEFAULT_WHATSAPP_TEMPLATE,
  paymentInfo: " BAC 123 ",
};

describe("7.1 · validateSettingsForm", () => {
  it("normaliza: recorta textos, delivery a centavos y locale según la moneda", () => {
    const r = validateSettingsForm(form);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toMatchObject({
        storeName: "Casa Urbana",
        currency: "USD",
        locale: "es-US",
        defaultDeliveryFee: 6050,
        paymentInfo: "BAC 123",
      });
      // el resultado cumple el esquema de dominio
      expect(StoreSettingsSchema.safeParse(r.value).success).toBe(true);
    }
  });

  it("delivery vacío = 0", () => {
    const r = validateSettingsForm({ ...form, defaultDeliveryFee: "" });
    expect(r.ok && r.value.defaultDeliveryFee).toBe(0);
  });

  it("reporta todos los errores a la vez", () => {
    const r = validateSettingsForm({
      ...form,
      storeName: "  ",
      defaultDeliveryFee: "abc",
      reservationDays: 0,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual([
        "defaultDeliveryFee",
        "reservationDays",
        "storeName",
      ]);
    }
  });

  it("rechaza más de 30 días y monedas no disponibles", () => {
    expect(validateSettingsForm({ ...form, reservationDays: 31 }).ok).toBe(
      false,
    );
    expect(validateSettingsForm({ ...form, currency: "EUR" }).ok).toBe(false);
  });
});

describe("7.1 · helpers", () => {
  it("monedas: solo NIO y USD", () => {
    expect(localeForCurrency("NIO")).toBe("es-NI");
    expect(localeForCurrency("USD")).toBe("es-US");
    expect(localeForCurrency("EUR")).toBeUndefined();
  });

  it("centsToInput", () => {
    expect(centsToInput(6000)).toBe("60");
    expect(centsToInput(6050)).toBe("60.50");
  });

  it("insertPlaceholder inserta en el cursor y reemplaza la selección", () => {
    expect(insertPlaceholder("Hola ", "cliente", 5, 5)).toEqual({
      text: "Hola {cliente}",
      cursor: 14,
    });
    expect(insertPlaceholder("Hola XX!", "tienda", 5, 7).text).toBe(
      "Hola {tienda}!",
    );
  });

  it("la vista previa usa la moneda y los datos de pago", () => {
    const text = previewTemplate({
      ...form,
      storeName: "Casa Urbana",
      locale: "es-US",
      paymentInfo: "BAC 123",
    });
    expect(text).toContain("Hola María");
    expect(text).toContain("*$2,110.00*");
    expect(text).toContain("Datos de pago:\nBAC 123");
  });
});

describe("7.1 · compatibilidad de ajustes guardados", () => {
  it("ajustes antiguos sin paymentInfo se leen con cadena vacía", () => {
    const r = StoreSettingsSchema.parse({
      storeName: "X",
      currency: "NIO",
      locale: "es-NI",
      defaultDeliveryFee: 0,
      whatsappTemplate: "",
      reservationDays: 7,
    });
    expect(r.paymentInfo).toBe("");
  });
});
