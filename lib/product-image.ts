/**
 * Foto de producto en tamaño de tarjeta del POS.
 *
 * Las fotos se suben a Cloudinary en tamaño original (15–300 KB). En la grilla
 * del POS se muestran pequeñas, así que se pide a Cloudinary una versión de
 * 400 px de ancho con calidad automática (2–8 veces más liviana). Esa misma
 * dirección es la que el service worker guarda para trabajar sin internet.
 *
 * No se usa f_auto: cambia el formato según el navegador y la copia guardada
 * podría no coincidir. Direcciones que no son de Cloudinary, o que ya traen
 * transformación, se dejan como están.
 */
const POS_TRANSFORM = "w_400,c_limit,q_auto";

export function posProductImageUrl(url: string | null | undefined): string {
  if (!url) return "";
  const marker = "/image/upload/";
  if (!url.startsWith("https://res.cloudinary.com/") || !url.includes(marker)) return url;
  const [base, rest] = url.split(marker);
  // Ya transformada (p. ej. "w_200,c_fill/v123/..."): el primer tramo tiene "_" y no es la versión.
  const first = rest.split("/")[0];
  if (/^[a-z]{1,3}_/.test(first) && !/^v\d+$/.test(first)) return url;
  return `${base}${marker}${POS_TRANSFORM}/${rest}`;
}

/** Fotos (en tamaño POS) de una lista de productos, sin repetir. */
export function posProductImageUrls(products: { images?: string[] | null }[]): string[] {
  const urls = new Set<string>();
  for (const p of products) {
    const first = Array.isArray(p.images) ? p.images[0] : undefined;
    const url = posProductImageUrl(first);
    if (url) urls.add(url);
  }
  return [...urls];
}
