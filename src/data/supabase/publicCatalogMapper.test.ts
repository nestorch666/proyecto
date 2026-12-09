import { describe, expect, it } from "vitest";
import { createMemoryRepos } from "../mock/memoryRepos";
import {
  InvalidPhoneError,
  NotFoundError,
  RateLimitError,
} from "../repositories";
import {
  publicCatalogFromRpc,
  receiptFromRpc,
  translatePublicCatalogError,
} from "./publicCatalogMapper";

describe("9.6 · publicCatalogFromRpc", () => {
  it("acepta lo que devuelve la base (sin foto ni WhatsApp)", () => {
    const parsed = publicCatalogFromRpc({
      storeName: "Casa Urbana",
      currency: "NIO",
      locale: "es-NI",
      products: [
        {
          id: "p1",
          name: "Camisa",
          category: "Camisas",
          price: 10000,
          variants: [{ id: "v1", size: "M", color: "Azul", available: false }],
        },
      ],
    });
    expect(parsed.whatsappPhone).toBeUndefined();
    expect(parsed.products[0]?.photoUrl).toBeUndefined();
    expect(parsed.products[0]?.variants[0]?.available).toBe(false);
  });

  it("tiene la misma forma que el mock (la especificación)", async () => {
    const mock = createMemoryRepos({ storage: null, latencyMs: 0 });
    const spec = await mock.publicCatalog.getCatalog("tienda-demo");
    // Lo que la base enviaría: el mismo objeto, sin campos vacíos.
    const wire = JSON.parse(JSON.stringify(spec));
    expect(publicCatalogFromRpc(wire)).toEqual(spec);
  });

  it("rechaza respuestas con otra forma", () => {
    expect(() => publicCatalogFromRpc({ storeName: "x" })).toThrow();
    expect(() => publicCatalogFromRpc(null)).toThrow();
  });
});

describe("9.6 · receiptFromRpc", () => {
  it("valida el número de pedido", () => {
    expect(receiptFromRpc({ orderNumber: "#0042" })).toEqual({
      orderNumber: "#0042",
    });
    expect(() => receiptFromRpc({ orderNumber: "42" })).toThrow();
  });
});

describe("9.6 · translatePublicCatalogError", () => {
  const t = (message: string, details?: string) =>
    translatePublicCatalogError({ message, details }, "casa");

  it("not_found: catálogo o prenda → NotFoundError", () => {
    expect(t("not_found", "catalog")).toBeInstanceOf(NotFoundError);
    expect((t("not_found", "catalog") as NotFoundError).entity).toBe(
      "Catálogo",
    );
    expect((t("not_found", "variant") as NotFoundError).entity).toBe(
      "Producto",
    );
  });

  it("rate_limited: por teléfono o por tienda", () => {
    const phone = t("rate_limited", "phone");
    const store = t("rate_limited", "store");
    expect(phone).toBeInstanceOf(RateLimitError);
    expect((phone as RateLimitError).scope).toBe("phone");
    expect((store as RateLimitError).scope).toBe("store");
  });

  it("invalid_input: teléfono → InvalidPhoneError; lo demás, mensaje legible", () => {
    expect(t("invalid_input", "Revisa tu número de teléfono")).toBeInstanceOf(
      InvalidPhoneError,
    );
    expect(t("invalid_input", "Máximo 240 prendas por solicitud").message).toBe(
      "Máximo 240 prendas por solicitud",
    );
  });

  it("lo desconocido se devuelve tal cual", () => {
    expect(t("boom").message).toBe("boom");
    expect(translatePublicCatalogError({}, "x").message).toBe(
      "Error desconocido",
    );
  });
});
