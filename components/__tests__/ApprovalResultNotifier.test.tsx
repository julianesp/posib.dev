/** @jest-environment jsdom */
import { render, waitFor } from '@testing-library/react';
import Swal from 'sweetalert2';
import { ApprovalResultNotifier } from '../dashboard/approval-result-notifier';
import { getApprovalRequests } from '@/lib/cloudflare-api';

jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken: async () => 'token' }) }));
jest.mock('sweetalert2', () => ({ __esModule: true, default: { fire: jest.fn().mockResolvedValue({}) } }));
jest.mock('@/lib/cloudflare-api', () => ({
  getApprovalRequests: jest.fn(),
  invalidateSalesCache: jest.fn(),
  invalidateProductsCache: jest.fn(),
  invalidateCustomersCache: jest.fn(),
}));

const base = {
  team_member_id: 'tm', requester_name: 'Ana', method: 'DELETE', path: '/api/sales/x',
  reason: 'motivo', created_at: new Date().toISOString(),
};
const request = (over: object) => ({
  id: 'a1', summary: 'Anular la venta VTA-1', status: 'approved', result: null,
  resolved_at: new Date().toISOString(), ...base, ...over,
});
const fire = Swal.fire as jest.Mock;

beforeEach(() => {
  localStorage.clear();
  fire.mockClear();
});

it('avisa con un modal cuando el dueño aprueba, y solo una vez', async () => {
  (getApprovalRequests as jest.Mock).mockResolvedValue([request({})]);
  const { unmount } = render(<ApprovalResultNotifier />);

  await waitFor(() => expect(fire).toHaveBeenCalledTimes(1));
  expect(fire.mock.calls[0][0]).toMatchObject({ icon: 'success', title: 'El dueño aprobó tu solicitud' });
  unmount();

  render(<ApprovalResultNotifier />); // otra carga de página: ya la vio
  await new Promise((r) => setTimeout(r, 50));
  expect(fire).toHaveBeenCalledTimes(1);
});

it('si rechaza, muestra su nota', async () => {
  (getApprovalRequests as jest.Mock).mockResolvedValue([
    request({ id: 'r1', status: 'rejected', result: 'Hablemos mañana' }),
  ]);
  render(<ApprovalResultNotifier />);

  await waitFor(() => expect(fire).toHaveBeenCalledTimes(1));
  expect(fire.mock.calls[0][0]).toMatchObject({ icon: 'error', title: 'El dueño rechazó tu solicitud' });
  expect(fire.mock.calls[0][0].html).toContain('Hablemos mañana');
});

it('no avisa de las pendientes, las canceladas ni las de hace más de 48 horas', async () => {
  const viejo = new Date(Date.now() - 49 * 3600 * 1000).toISOString();
  (getApprovalRequests as jest.Mock).mockResolvedValue([
    request({ id: 'p', status: 'pending', resolved_at: null }),
    request({ id: 'c', status: 'cancelled' }),
    request({ id: 'v', resolved_at: viejo }),
  ]);
  render(<ApprovalResultNotifier />);
  await new Promise((r) => setTimeout(r, 50));
  expect(fire).not.toHaveBeenCalled();
});

it('escapa el texto para que una nota no inyecte HTML', async () => {
  (getApprovalRequests as jest.Mock).mockResolvedValue([
    request({ id: 'x', status: 'rejected', result: '<img src=x onerror=alert(1)>' }),
  ]);
  render(<ApprovalResultNotifier />);
  await waitFor(() => expect(fire).toHaveBeenCalled());
  expect(fire.mock.calls[0][0].html).not.toContain('<img');
});
