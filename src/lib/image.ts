/** Compresión de fotos en el cliente antes de subirlas (tarea 8.4). */

export const MAX_PHOTO_SIDE = 1200;
export const PHOTO_QUALITY = 0.82;

/** Escala (w, h) para que el lado mayor no pase de `max`, sin agrandar ni deformar. */
export function fitWithin(
  width: number,
  height: number,
  max: number = MAX_PHOTO_SIDE,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Extensión de archivo para el tipo devuelto por el navegador. */
export function extensionFor(mime: string): string {
  if (mime === "image/webp") return "webp";
  if (mime === "image/png") return "png";
  return "jpg";
}

export type CompressedPhoto = { blob: Blob; mime: string };

/**
 * Reduce a ≤ 1200 px y recodifica a WebP (si el navegador no lo soporta, JPEG).
 * Respeta la orientación EXIF del celular.
 */
export async function compressPhoto(source: Blob): Promise<CompressedPhoto> {
  const bitmap = await createImageBitmap(source, {
    imageOrientation: "from-image",
  });
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo procesar la foto");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", PHOTO_QUALITY),
    );
    if (!blob) throw new Error("No se pudo comprimir la foto");
    return { blob, mime: blob.type || "image/webp" };
  } finally {
    bitmap.close();
  }
}
