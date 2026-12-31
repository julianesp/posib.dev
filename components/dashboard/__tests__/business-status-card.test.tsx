/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { BusinessStatusCard } from '../business-status-card';

const getToken = jest.fn();
jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken }) }));
jest.mock('@/lib/cloudflare-api', () => ({
  getSales: jest.fn(async () => [{ sale_number: 'VTA-1', status: 'completada', total: 5000, created_at: new Date().toISOString(), items: [] }]),
  getProducts: jest.fn(async () => []),
  getCustomers: jest.fn(async () => [{ name: 'Ana', current_debt: 1000 }]),
  getSelectedTenantId: () => 't1',
  tenantHeaders: () => ({}),
}));

const clic = () => fireEvent.click(screen.getByRole('button', { name: 'Ver cómo va mi negocio' }));
beforeEach(() => localStorage.clear());

it('un clic muestra cifras y consejos; el mismo día no vuelve a gastar IA', async () => {
  const f = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ consejos: ['Cobra los fiados'] }) });
  global.fetch = f as unknown as typeof fetch;
  const { unmount } = render(<BusinessStatusCard />);
  clic();
  expect(await screen.findByText('Tu negocio va bien')).toBeInTheDocument();
  expect(await screen.findByText('Cobra los fiados')).toBeInTheDocument();
  expect(f.mock.calls[0][1].body).not.toContain('Ana');
  unmount();
  render(<BusinessStatusCard />);
  clic();
  expect(await screen.findByText('Cobra los fiados')).toBeInTheDocument();
  expect(f).toHaveBeenCalledTimes(1);
});

it('si la IA falla, las cifras salen igual', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'x' }) }) as unknown as typeof fetch;
  render(<BusinessStatusCard />);
  clic();
  expect(await screen.findByText(/La IA no está disponible/)).toBeInTheDocument();
  expect(screen.getByText(/1 cliente te debe/)).toBeInTheDocument();
});
