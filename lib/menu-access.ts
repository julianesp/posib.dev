/**
 * ¿Quién ve cada opción del menú del panel? (components/dashboard/sidebar.tsx)
 *
 * - ownerOnly: solo el dueño de la tienda (p. ej. Rentabilidad y Equipo). Los
 *   empleados no la ven aunque tengan permisos, ni siquiera el rol Administrador.
 * - adminOnly: el dueño y los empleados con rol Administrador. Un cajero o un
 *   ayudante (rol Personalizado) nunca.
 * - permissions: el dueño siempre; un empleado si tiene al menos uno.
 * - Sin permisos definidos: solo el dueño.
 *
 * El campo `roles` de cada opción es informativo: no decide nada.
 */
export interface MenuAccessItem {
  ownerOnly?: boolean;
  adminOnly?: boolean;
  permissions?: readonly string[];
}

export interface MenuUser {
  isOwner: boolean;
  /** Empleado con rol Administrador. */
  isAdmin?: boolean;
  can: (permission: string) => boolean;
}

export function canSeeMenuItem(item: MenuAccessItem, user: MenuUser): boolean {
  if (item.ownerOnly) return user.isOwner;
  if (user.isOwner) return true;
  if (item.adminOnly) return !!user.isAdmin;
  if (item.permissions && item.permissions.length > 0) {
    return item.permissions.some((p) => user.can(p));
  }
  return false;
}

/**
 * Páginas con información privada de la tienda. El menú las oculta y
 * EmployeeRouteGuard no deja abrirlas escribiendo la dirección.
 */
export const PRIVATE_PAGES = {
  '/dashboard': { adminOnly: true },
  '/dashboard/store-config': { permissions: ['access_online_store'] },
  '/dashboard/web-orders': { permissions: ['manage_online_orders'] },
  '/dashboard/vender-mas': { permissions: ['view_offers'] },
} as const satisfies Record<string, MenuAccessItem>;

/** Regla de la página si es privada; null si cualquiera del equipo puede abrirla. */
export function privatePageRule(pathname: string | null): MenuAccessItem | null {
  const path = (pathname ?? '').replace(/\/+$/, '');
  for (const [page, rule] of Object.entries(PRIVATE_PAGES)) {
    // '/dashboard' es solo el panel: las demás páginas también empiezan así.
    if (path === page || (page !== '/dashboard' && path.startsWith(`${page}/`))) return rule;
  }
  return null;
}

/** Primera página a la que puede entrar un empleado, o null si no tiene ninguna. */
export function employeeHome(can: (permission: string) => boolean): string | null {
  const pages: Array<[string, string]> = [
    ['access_pos', '/dashboard/pos'],
    ['view_sales_history', '/dashboard/sales'],
    ['view_products', '/dashboard/products'],
    ['view_inventory', '/dashboard/inventory'],
    ['view_customers', '/dashboard/customers'],
    ['view_debtors', '/dashboard/debtors'],
    ['manage_online_orders', '/dashboard/web-orders'],
    ['access_online_store', '/dashboard/store-config'],
    ['manage_purchase_orders', '/dashboard/payables'],
    ['view_offers', '/dashboard/vender-mas'],
  ];
  return pages.find(([permission]) => can(permission))?.[1] ?? null;
}
