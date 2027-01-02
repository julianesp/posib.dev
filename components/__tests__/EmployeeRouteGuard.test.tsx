/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { EmployeeRouteGuard } from '../dashboard/employee-route-guard';

const replace = jest.fn();
const router = { replace };
let path = '/dashboard';
let perms = { isOwner: false, isAdmin: false, loading: false, can: (p: string): boolean => p === 'access_pos' };
jest.mock('next/navigation', () => ({ usePathname: () => path, useRouter: () => router }));
jest.mock('@/hooks/usePermissions', () => ({ usePermissions: () => perms }));

const abrir = (isTeamMember = true) =>
  render(<EmployeeRouteGuard isTeamMember={isTeamMember}><p>Ventas de Hoy</p></EmployeeRouteGuard>);
const visible = () => screen.queryByText('Ventas de Hoy') !== null;

beforeEach(() => {
  replace.mockClear();
  path = '/dashboard';
  perms = { isOwner: false, isAdmin: false, loading: false, can: (p) => p === 'access_pos' };
});

it('el cajero no ve el panel: va a la caja', () => {
  abrir();
  expect(visible()).toBe(false);
  expect(replace).toHaveBeenCalledWith('/dashboard/pos');
});

it('mientras se confirman los permisos no muestra nada ni redirige', () => {
  perms.loading = true;
  abrir();
  expect(visible()).toBe(false);
  expect(replace).not.toHaveBeenCalled();
});

it('no estorba al dueño, al administrador ni a la caja', () => {
  abrir(false).unmount();
  perms.isAdmin = true;
  const admin = abrir();
  expect(visible()).toBe(true);
  admin.unmount();
  perms.isAdmin = false;
  path = '/dashboard/pos';
  abrir();
  expect(visible()).toBe(true);
  expect(replace).not.toHaveBeenCalled();
});

it('sin ningún permiso explica qué hacer', () => {
  perms.can = () => false;
  abrir();
  expect(screen.getByText(/Pídele acceso al dueño/)).toBeTruthy();
});
