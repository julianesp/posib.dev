import type { MetadataRoute } from 'next';

const BASE_URL = 'https://posib.dev';

/**
 * Mapa del sitio para los buscadores. Solo se incluyen las páginas públicas
 * indexables. Las páginas propias (tienda online, facturación electrónica,
 * precios, entrar) ayudan a que Google muestre enlaces debajo del resultado
 * al buscar "posib". Las rutas privadas (/dashboard, /api) y utilidades
 * internas quedan fuera y se bloquean además en robots.ts.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    {
      url: BASE_URL,
      lastModified,
      changeFrequency: 'weekly',
      priority: 1,
    },
    // Páginas informativas públicas.
    ...[
      { path: '/tienda-online', priority: 0.9 },
      // Oculta por ahora (dic 2026):
      // { path: '/facturacion-electronica', priority: 0.9 },
      { path: '/precios', priority: 0.9 },
      { path: '/sign-in', priority: 0.6 },
      { path: '/sign-up', priority: 0.7 },
      { path: '/acerca', priority: 0.7 },
      { path: '/funcionalidades', priority: 0.8 },
      { path: '/como-empezar', priority: 0.8 },
      { path: '/descargar', priority: 0.7 },
      { path: '/contacto', priority: 0.6 },
      { path: '/terminos', priority: 0.3 },
      { path: '/privacidad', priority: 0.3 },
    ].map(({ path, priority }) => ({
      url: `${BASE_URL}${path}`,
      lastModified,
      changeFrequency: 'monthly' as const,
      priority,
    })),
  ];
}
