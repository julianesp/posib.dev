'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { esRutaPublicaMedible, trackMetaPageView } from '@/lib/meta-pixel';

/**
 * Píxel de Meta: mide las visitas a las páginas PÚBLICAS de posib.dev
 * (inicio, registro, funcionalidades, etc.). No hace nada en /dashboard ni en
 * las tiendas de los clientes. Se dispara en cada cambio de ruta porque la web
 * es una SPA de Next.js.
 */
export default function MetaPixel() {
  const pathname = usePathname();

  useEffect(() => {
    if (!esRutaPublicaMedible(pathname)) return;
    trackMetaPageView();
  }, [pathname]);

  return null;
}
