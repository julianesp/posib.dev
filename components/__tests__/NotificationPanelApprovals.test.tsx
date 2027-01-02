/**
 * @jest-environment jsdom
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NotificationPanel } from '../dashboard/notification-panel';
import { getApprovalRequests } from '@/lib/cloudflare-api';

const push = jest.fn();
const getToken = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken }) }));
jest.mock('@/lib/notification-sound', () => ({
  playBellSound: jest.fn(),
  isNotificationSoundEnabled: () => false,
  setNotificationSoundEnabled: jest.fn(),
}));
jest.mock('@/lib/cloudflare-api', () => ({ getApprovalRequests: jest.fn() }));
jest.mock('@/lib/dashboard-helpers', () => ({}));
jest.mock('@/lib/cloudflare-credit-helpers', () => ({}));
jest.mock('@/lib/subscription-helpers', () => ({}));

beforeEach(() => {
  localStorage.clear();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  (getApprovalRequests as jest.Mock).mockReset().mockResolvedValue([
    {
      id: 'apr_1', requester_name: 'Ana Cajera', status: 'pending',
      summary: 'Cambiar el producto «Pan»: precio: $2.500 → $2.000', created_at: '2027-01-02T14:08:24.183Z',
    },
  ]);
});

it('el dueño ve en la campana lo que pide su empleado y llega a Autorizaciones', async () => {
  render(<NotificationPanel showApprovals />);
  expect(await screen.findByText('1')).toBeTruthy(); // número rojo sin abrir el panel
  await userEvent.click(screen.getAllByRole('button')[0]);
  await userEvent.click(await screen.findByText('Ana Cajera pide tu autorización'));
  expect(push).toHaveBeenCalledWith('/dashboard/autorizaciones');
});

it('el empleado no consulta ni ve avisos de autorización', async () => {
  render(<NotificationPanel />);
  await waitFor(() => expect(getApprovalRequests).not.toHaveBeenCalled());
});
