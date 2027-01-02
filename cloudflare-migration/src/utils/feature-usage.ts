/**
 * Páginas y herramientas que se miden en el panel «Lo que más usan».
 * La clave de una página es su ruta; la de una herramienta empieza por "tool:".
 * Al crear una página nueva en app/dashboard hay que agregarla aquí (lo exige
 * tests/worker/feature-usage.test.ts).
 */
export const FEATURES: Record<string, string> = {
  '/dashboard': 'Panel de control',
  '/dashboard/pos': 'Punto de Venta',
  '/dashboard/products': 'Productos',
  '/dashboard/products/new': 'Crear producto',
  '/dashboard/products/import': 'Importar productos',
  '/dashboard/products/precios': 'Precios del día',
  '/dashboard/products/quick-add': 'Agregar productos rápido',
  '/dashboard/products/review': 'Revisar catálogo',
  '/dashboard/products/[id]': 'Editar producto',
  '/dashboard/inventory': 'Inventario',
  '/dashboard/customers': 'Clientes',
  '/dashboard/customers/new': 'Crear cliente',
  '/dashboard/customers/[id]': 'Ficha del cliente',
  '/dashboard/debtors': 'Deudores',
  '/dashboard/debtors/[id]': 'Deuda de un cliente',
  '/dashboard/payables': 'Por pagar',
  '/dashboard/payables/factura': 'Factura de proveedor por foto',
  '/dashboard/suppliers': 'Proveedores',
  '/dashboard/suppliers/new': 'Crear proveedor',
  '/dashboard/suppliers/[id]': 'Ficha del proveedor',
  '/dashboard/suppliers/[id]/new-purchase': 'Registrar compra',
  '/dashboard/suppliers/[id]/scan-invoice': 'Compra por foto de factura',
  '/dashboard/purchase-stats': 'Estadísticas de compras',
  '/dashboard/sales': 'Ventas',
  '/dashboard/sales/caja': 'Cierres de caja',
  '/dashboard/sales/import': 'Importar ventas',
  '/dashboard/sales/informes': 'Informes mensuales',
  '/dashboard/rentabilidad': 'Rentabilidad',
  '/dashboard/offers': 'Ofertas',
  '/dashboard/store-config': 'Tienda Online',
  '/dashboard/web-orders': 'Pedidos Web',
  '/dashboard/vender-mas': 'Publicidad',
  '/dashboard/analytics': 'Análisis IA',
  '/dashboard/email-settings': 'Email Marketing',
  '/dashboard/autorizaciones': 'Autorizaciones',
  '/dashboard/team': 'Equipo',
  '/dashboard/config': 'Configuración',
  '/dashboard/subscription': 'Mi plan y pagos',
  'tool:calculadora': 'Calculadora de la caja',
  'tool:con-cuanto-paga': '¿Con cuánto paga?',
  'tool:camara': 'Escanear con la cámara (caja)',
  'tool:practica': 'Modo práctica',
  'tool:ayuda': 'Ayudas «¿Dudas?»',
  'tool:catalogo-pdf': 'Catálogo en PDF',
};

const PATTERNS = Object.keys(FEATURES)
  .filter((k) => k.includes('[id]'))
  .map((key) => ({ key, parts: key.split('/') }));

/** Ruta o herramienta recibida del navegador → clave conocida, o null si no se mide. */
export function featureKey(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  const path = raw.split(/[?#]/)[0].replace(/\/+$/, '');
  if (Object.keys(FEATURES).includes(path) && !path.includes('[')) return path;
  if (path.startsWith('/dashboard/subscription/')) return '/dashboard/subscription';
  if (path.startsWith('/dashboard/admin/')) return null;
  const parts = path.split('/');
  return PATTERNS.find((p) =>
    p.parts.length === parts.length && p.parts.every((s, i) => s === '[id]' ? parts[i] !== '' : s === parts[i])
  )?.key ?? null;
}

export function isTool(key: string): boolean {
  return key.startsWith('tool:');
}

/** Día de Colombia (UTC-5) de hace `daysAgo` días. */
export function colombiaDay(now: number, daysAgo = 0): string {
  return new Date(now - (5 + daysAgo * 24) * 3600_000).toISOString().slice(0, 10);
}
