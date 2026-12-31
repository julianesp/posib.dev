import { canSeeMenuItem } from '../menu-access';

const owner = { isOwner: true, can: () => false };
const cajero = (perms: string[]) => ({ isOwner: false, can: (p: string) => perms.includes(p) });

describe('canSeeMenuItem', () => {
  it('Rentabilidad (solo dueño): un cajero con Ver Historial de Ventas no la ve', () => {
    const rentabilidad = { ownerOnly: true };
    expect(canSeeMenuItem(rentabilidad, owner)).toBe(true);
    expect(canSeeMenuItem(rentabilidad, cajero(['view_sales_history', 'view_dashboard']))).toBe(false);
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
