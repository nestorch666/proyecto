import { describe, expect, it } from "vitest";
import { PermissionError, StaffError } from "../repositories";
import { translateStaffError } from "./staffErrors";

describe("errores del personal (0011) → dominio", () => {
  it("sin permiso: forbidden o 42501 de RLS", () => {
    expect(
      translateStaffError({ message: "forbidden", code: "42501" }),
    ).toBeInstanceOf(PermissionError);
    expect(
      translateStaffError({
        message:
          'new row violates row-level security policy for table "products"',
        code: "42501",
      }),
    ).toBeInstanceOf(PermissionError);
  });

  it("reglas del personal con su código", () => {
    for (const code of [
      "already_member",
      "already_has_store",
      "last_owner",
      "cannot_change_self",
      "cannot_change_owner",
      "not_found",
    ] as const) {
      const e = translateStaffError({ message: code, code: "P0001" });
      expect(e).toBeInstanceOf(StaffError);
      expect((e as StaffError).code).toBe(code);
    }
  });

  it("correo inválido", () => {
    const e = translateStaffError({
      message: "invalid_input",
      details: "Correo inválido",
    });
    expect((e as StaffError).code).toBe("invalid_email");
  });

  it("lo desconocido conserva el mensaje", () => {
    const e = translateStaffError({ message: "boom", code: "XX000" });
    expect(e).not.toBeInstanceOf(StaffError);
    expect(e.message).toBe("boom");
  });
});
