import type { MetadataRoute } from 'next';

const BASE_URL = 'https://posib.dev';

/**
 * Reglas para los rastreadores. Se permite indexar el sitio público y se
 * bloquean las zonas privadas (panel, API y tiendas de cada negocio) para que
 * no aparezcan en los buscadores. Entrar y Crear cuenta sí se indexan: Google
 * los suele mostrar como enlaces bajo el resultado de "posib".
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/dashboard/',
        '/api/',
        '/store/',
        '/fix-trial',
      ],
    },
    sitemap: `${BASE_URL}/sitemap.xml`,
    host: BASE_URL,
  };
}
