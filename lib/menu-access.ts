/**
 * ¿Quién ve cada opción del menú del panel? (components/dashboard/sidebar.tsx)
 *
 * - ownerOnly: solo el dueño de la tienda (p. ej. Rentabilidad y Equipo). Los
 *   empleados no la ven aunque tengan permisos, ni siquiera el rol Administrador.
 * - permissions: el dueño siempre; un empleado si tiene al menos uno.
 * - Sin permisos definidos: solo el dueño.
 *
 * El campo `roles` de cada opción es informativo: no decide nada.
 */
export interface MenuAccessItem {
  ownerOnly?: boolean;
  permissions?: readonly string[];
}

export function canSeeMenuItem(
  item: MenuAccessItem,
  user: { isOwner: boolean; can: (permission: string) => boolean },
): boolean {
  if (item.ownerOnly) return user.isOwner;
  if (user.isOwner) return true;
  if (item.permissions && item.permissions.length > 0) {
    return item.permissions.some((p) => user.can(p));
  }
  return false;
}
