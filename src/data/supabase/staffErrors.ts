import {
  PermissionError,
  StaffError,
  type StaffErrorCode,
} from "../repositories";

/** Error de PostgREST/RPC (message = código que lanza la función, details = texto). */
export type PgError = {
  message?: string;
  details?: string | null;
  code?: string;
};

const CODES: readonly StaffErrorCode[] = [
  "already_member",
  "already_has_store",
  "last_owner",
  "cannot_change_self",
  "cannot_change_owner",
  "not_found",
];

/**
 * Traduce los errores de las funciones del personal (0011) y de RLS a errores de dominio.
 * `forbidden`/42501 = sin permiso (también si la persona fue suspendida). Lo desconocido
 * se devuelve como `Error` con los datos originales.
 */
export function translateStaffError(error: PgError): Error {
  if (error.code === "42501" || error.message === "forbidden") {
    return new PermissionError();
  }
  const code = CODES.find((c) => c === error.message);
  if (code) return new StaffError(code);
  if (
    error.message === "invalid_input" &&
    error.details === "Correo inválido"
  ) {
    return new StaffError("invalid_email");
  }
  return Object.assign(new Error(error.message ?? "Error desconocido"), error);
}
