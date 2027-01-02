import { getPermissionsForRole } from '../permissions';
import { canSeeMenuItem, employeeHome, PRIVATE_PAGES, privatePageRule } from '../menu-access';

const owner = { isOwner: true, can: () => false };
const cajero = (perms: string[]) => ({ isOwner: false, can: (p: string) => perms.includes(p) });

describe('canSeeMenuItem', () => {
  it('Rentabilidad (solo dueño): un cajero con Ver Historial de Ventas no la ve', () => {
    const rentabilidad = { ownerOnly: true };
    expect(canSeeMenuItem(rentabilidad, owner)).toBe(true);
    expect(canSeeMenuItem(rentabilidad, cajero(['view_sales_history']))).toBe(false);
  });

  it('una opción con permisos: la ve el dueño y el empleado que tiene alguno', () => {
    const ventas = { permissions: ['view_sales_history'] };
    expect(canSeeMenuItem(ventas, owner)).toBe(true);
    expect(canSeeMenuItem(ventas, cajero(['view_sales_history']))).toBe(true);
    expect(canSeeMenuItem(ventas, cajero(['access_pos']))).toBe(false);
  });

  it('una opción sin permisos definidos es solo del dueño', () => {
    expect(canSeeMenuItem({}, owner)).toBe(true);
    expect(canSeeMenuItem({}, cajero(['view_sales_history']))).toBe(false);
  });
});

describe('páginas privadas de la tienda', () => {
  const delRol = cajero(getPermissionsForRole('cajero'));

  it('un cajero no ve el panel ni nada de «Vende más»; el dueño sí', () => {
    for (const rule of Object.values(PRIVATE_PAGES)) {
      expect(canSeeMenuItem(rule, delRol)).toBe(false);
      expect(canSeeMenuItem(rule, owner)).toBe(true);
    }
  });

  it('el panel: ningún permiso lo abre, solo el rol Administrador', () => {
    const panel = PRIVATE_PAGES['/dashboard'];
    expect(canSeeMenuItem(panel, { isOwner: false, can: () => true })).toBe(false);
    expect(canSeeMenuItem(panel, { isOwner: false, isAdmin: true, can: () => true })).toBe(true);
  });

  it('solo protege las páginas privadas, no el resto del sistema', () => {
    expect(privatePageRule('/dashboard/')).toBe(PRIVATE_PAGES['/dashboard']);
    expect(privatePageRule('/dashboard/web-orders/123')).toBe(PRIVATE_PAGES['/dashboard/web-orders']);
    expect(privatePageRule('/dashboard/pos')).toBeNull();
    expect(privatePageRule('/dashboard/autorizaciones')).toBeNull();
  });

  it('lleva al cajero a la caja, y al ayudante a lo primero que puede usar', () => {
    expect(employeeHome(delRol.can)).toBe('/dashboard/pos');
    expect(employeeHome(cajero(['view_products']).can)).toBe('/dashboard/products');
    expect(employeeHome(() => false)).toBeNull();
  });
});
