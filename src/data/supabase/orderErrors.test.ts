import { describe, expect, it } from "vitest";
import {
  InvalidPaymentError,
  NotFoundError,
  OrderTransitionError,
} from "../repositories";
import { translateRpcError } from "./orderErrors";

describe("translateRpcError", () => {
  it("insufficient_stock → OrderTransitionError con los faltantes", () => {
    const err = translateRpcError({
      message: "insufficient_stock",
      details:
        '{"shortages": [{"available": 1, "requested": 2, "variantId": "v1"}]}',
    });
    expect(err).toBeInstanceOf(OrderTransitionError);
    expect((err as OrderTransitionError).detail).toEqual({
      code: "insufficient_stock",
      shortages: [{ variantId: "v1", requested: 2, available: 1 }],
    });
  });

  it("invalid_transition → OrderTransitionError con from/to", () => {
    const err = translateRpcError({
      message: "invalid_transition",
      details: '{"to": "reserved", "from": "delivered"}',
    });
    expect(err).toBeInstanceOf(OrderTransitionError);
    expect((err as OrderTransitionError).detail).toEqual({
      code: "invalid_transition",
      from: "delivered",
      to: "reserved",
    });
  });

  it("invalid_payment → InvalidPaymentError con el texto de la BD", () => {
    const err = translateRpcError({
      message: "invalid_payment",
      details: "El abono supera el saldo",
    });
    expect(err).toBeInstanceOf(InvalidPaymentError);
    expect(err.message).toBe("El abono supera el saldo");
  });

  it("not_found → NotFoundError según la entidad", () => {
    const order = translateRpcError(
      { message: "not_found", details: "order" },
      "o1",
    );
    expect(order).toBeInstanceOf(NotFoundError);
    expect(order).toMatchObject({ entity: "Pedido", id: "o1" });
    expect(
      translateRpcError({ message: "not_found", details: "customer" }),
    ).toMatchObject({ entity: "Cliente" });
    expect(
      translateRpcError({ message: "not_found", details: "variant" }),
    ).toMatchObject({ entity: "Variante" });
  });

  it("detalle ilegible o código desconocido: no se inventa un error de dominio", () => {
    const broken = translateRpcError({
      message: "insufficient_stock",
      details: "no es json",
    });
    expect(broken).not.toBeInstanceOf(OrderTransitionError);
    const other = translateRpcError({ message: "forbidden" });
    expect(other).toBeInstanceOf(Error);
    expect(other.message).toBe("forbidden");
  });
});
