// En el build de Cloudflare (vinext, POSIB_CF=1) next-pwa no aplica: solo
// envuelve la config de webpack, que vinext ignora, y al ser CommonJS rompe la
// carga de cloudflare.config.ts. La app registra su propio
// public/service-worker.js (lib/register-sw.ts).
// En .js (no .ts): vinext cargaba next.config.ts con el module runner de Vite
// y rompía la carga de módulos CommonJS (ERR_INVALID_RETURN_PROPERTY_VALUE).
/** @type {(config: import('next').NextConfig) => import('next').NextConfig} */
const withPWA = process.env.POSIB_CF
  ? (config) => config
  : (await import('@ducanh2912/next-pwa')).default({
      dest: 'public',
      disable: process.env.NODE_ENV === 'development',
    });

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {},
  async redirects() {
    return [
      // www → dominio principal; .well-known queda fuera
      {
        source: '/:path((?!\\.well-known/).*)',
        has: [{ type: 'host', value: 'www.posib.dev' }],
        destination: 'https://posib.dev/:path',
        permanent: true,
      },
    ];
  },
  serverExternalPackages: [
    'exceljs',
    'jspdf',
    'cloudinary',
    'node-forge',
    'xml-crypto',
    'xmldom',
    '@zxing/library',
  ],
  images: {
    // Las imágenes ya vienen optimizadas desde CDNs (Cloudinary, R2), así que
    // evitamos el optimizador de Next (/_next/image), que devolvía 402 en prod.
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.public.blob.vercel-storage.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.r2.dev',
        pathname: '/**',
      },
    ],
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  },
};

export default withPWA(nextConfig);
