/**
 * URLs que van DENTRO de los códigos QR.
 *
 * El escáner de la cámara de Xiaomi/HyperOS no reconoce los dominios `.dev`
 * como enlace (muestra "Buscar" en vez de "Abrir"), así que los QR apuntan a
 * una redirección propia en GitHub Pages (repo julianesp/julianesp.github.io,
 * archivo posib/index.html) que lleva al visitante a posib.dev.
 *
 * Los enlaces para copiar/compartir por texto siguen siendo los de posib.dev.
 */
export const QR_REDIRECT_BASE = 'https://julianesp.github.io/posib/';

/** URL para el QR de la tienda online de un tendero. */
export function getStoreQrUrl(storeSlug: string): string {
  return `${QR_REDIRECT_BASE}?t=${encodeURIComponent(storeSlug)}`;
}
