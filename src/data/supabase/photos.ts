import { compressPhoto, extensionFor } from "../../lib/image";
import { getSupabase } from "../../lib/supabase";

export const PHOTO_BUCKET = "product-photos";

/** Foto elegida en el formulario y todavía no subida (URL local del navegador). */
export function isLocalPhoto(url: string): boolean {
  return url.startsWith("blob:") || url.startsWith("data:");
}

/** Comprime (WebP ≤ 1200 px) y sube a `<tienda>/<uuid>.webp`; devuelve la URL pública. */
export async function uploadProductPhoto(
  storeId: string,
  localUrl: string,
): Promise<string> {
  const source = await (await fetch(localUrl)).blob();
  const { blob, mime } = await compressPhoto(source);
  const path = `${storeId}/${crypto.randomUUID()}.${extensionFor(mime)}`;
  const bucket = getSupabase().storage.from(PHOTO_BUCKET);
  const { error } = await bucket.upload(path, blob, {
    contentType: mime,
    cacheControl: "31536000",
  });
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}

/** Ruta dentro del bucket a partir de la URL pública (o `null` si no es nuestra). */
export function photoPathFromUrl(url: string): string | null {
  const marker = `/object/public/${PHOTO_BUCKET}/`;
  const at = url.indexOf(marker);
  return at === -1 ? null : decodeURIComponent(url.slice(at + marker.length));
}

/** Borra una foto reemplazada; si falla no importa (queda un archivo huérfano). */
export async function deleteProductPhoto(url: string): Promise<void> {
  const path = photoPathFromUrl(url);
  if (!path) return;
  await getSupabase().storage.from(PHOTO_BUCKET).remove([path]);
}
