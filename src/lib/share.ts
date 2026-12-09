/**
 * Compartir una prenda (foto + texto) con la hoja de compartir del celular.
 * Todo lo del navegador entra por `ShareEnv` para poder probar los casos sin un navegador.
 */

export type ShareEnv = {
  fetch: (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  /** Abre WhatsApp con el texto cuando no hay hoja de compartir. */
  openWhatsApp: (text: string) => void;
};

/** Qué pasó: la foto salió, solo el texto, o la persona cerró la hoja. */
export type ShareOutcome =
  | { kind: "file" }
  | {
      kind: "text";
      /** Por qué no fue la foto: `none` = la prenda no tiene foto (no hay nada que avisar). */
      reason: "none" | "unavailable" | "unsupported";
    }
  | { kind: "cancelled" };

const PHOTO_TIMEOUT_MS = 8000;

function extensionOf(mime: string): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/svg+xml") return "svg";
  return mime.split("/")[1] ?? "img";
}

/** Nombre de archivo seguro a partir del nombre de la prenda ("Camisa Ñ" → "camisa-n"). */
export function photoFileName(productName: string, mime: string): string {
  const base = productName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "prenda"}.${extensionOf(mime)}`;
}

/** Descarga la foto como archivo; `null` si no se pudo (red, formato o demora). */
export async function loadPhotoFile(
  url: string,
  productName: string,
  fetchFn: ShareEnv["fetch"],
): Promise<File | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PHOTO_TIMEOUT_MS);
  try {
    const res = await fetchFn(url, { signal: controller.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;
    return new File([blob], photoFileName(productName, blob.type), {
      type: blob.type,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** La persona cerró la hoja de compartir (no es un error). */
const isAbort = (e: unknown) => e instanceof Error && e.name === "AbortError";

/**
 * Comparte `text` con la foto si se puede. `file` ya viene descargado (se precarga al abrir
 * la pantalla: algunos navegadores exigen compartir justo después del toque).
 * `hasPhoto` distingue "no tiene foto" de "la foto no cargó".
 */
export async function shareProduct(
  input: { text: string; file: File | null; hasPhoto: boolean },
  env: ShareEnv,
): Promise<ShareOutcome> {
  const { text, file, hasPhoto } = input;
  let reason: "none" | "unavailable" | "unsupported" = hasPhoto
    ? "unavailable"
    : "none";

  if (file && env.share) {
    const withFile: ShareData = { text, files: [file] };
    if (env.canShare?.(withFile)) {
      try {
        await env.share(withFile);
        return { kind: "file" };
      } catch (e) {
        if (isAbort(e)) return { kind: "cancelled" };
        reason = "unsupported";
      }
    } else {
      reason = "unsupported";
    }
  } else if (file) {
    reason = "unsupported";
  }

  // Solo texto.
  if (env.share) {
    try {
      await env.share({ text });
      return { kind: "text", reason };
    } catch (e) {
      if (isAbort(e)) return { kind: "cancelled" };
    }
  }
  env.openWhatsApp(text);
  return { kind: "text", reason };
}

/** Entorno real del navegador. */
export function browserShareEnv(): ShareEnv {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  return {
    fetch: (url, init) => fetch(url, init),
    share: nav?.share ? (d) => nav.share(d) : undefined,
    canShare: nav?.canShare ? (d) => nav.canShare(d) : undefined,
    openWhatsApp: (text) => {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(text)}`,
        "_blank",
        "noopener",
      );
    },
  };
}
