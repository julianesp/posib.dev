/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { WhatsAppInterestModal } from '../dashboard/whatsapp-interest-modal';
import { getWhatsAppInterest, saveWhatsAppInterest } from '@/lib/cloudflare-api';

const getToken = async () => 't';
jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken }) }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/lib/cloudflare-api', () => ({ getWhatsAppInterest: jest.fn(), saveWhatsAppInterest: jest.fn() }));

const get = getWhatsAppInterest as jest.Mock;
const save = saveWhatsAppInterest as jest.Mock;
const aviso = () => screen.queryByText(/Este servicio tiene costo/);
const abrir = async () => {
  render(<WhatsAppInterestModal />);
  await act(async () => { await jest.advanceTimersByTimeAsync(6000); });
};

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2027-01-03T15:00:00Z'));
  get.mockReset().mockResolvedValue({ answer: null });
  save.mockReset().mockResolvedValue(undefined);
  document.body.innerHTML = '';
});
afterEach(() => jest.useRealTimers());

it('dice que tiene costo y guarda «Me interesa»', async () => {
  await abrir();
  expect(aviso()).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByText('Me interesa')); });
  expect(save).toHaveBeenCalledWith('yes', getToken);
  expect(aviso()).toBeNull();
});

it('si no se pudo guardar sigue abierto para intentar de nuevo', async () => {
  save.mockRejectedValue(new Error('sin red'));
  await abrir();
  await act(async () => { fireEvent.click(screen.getByText('No, gracias')); });
  expect(aviso()).toBeTruthy();
});

it('no sale si la tienda ya respondió, si falla el servidor o si el precio ya venció', async () => {
  get.mockResolvedValue({ answer: 'no' });
  await abrir();
  get.mockRejectedValue(new Error('500'));
  await abrir();
  get.mockClear();
  jest.setSystemTime(new Date('2027-04-02T15:00:00Z'));
  await abrir();
  expect(get).not.toHaveBeenCalled();
  expect(aviso()).toBeNull();
});

it('espera a que se cierre otro modal', async () => {
  const otro = document.createElement('div');
  otro.setAttribute('data-blocking-modal', '');
  document.body.appendChild(otro);
  await abrir();
  expect(aviso()).toBeNull();
  otro.remove();
  await act(async () => { await jest.advanceTimersByTimeAsync(6000); });
  expect(aviso()).toBeTruthy();
});
