/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://posib.dev/dashboard/pos"}
 */
import { act, render } from '@testing-library/react';
import { UsageTracker } from '../dashboard/usage-tracker';
import { recordTool } from '@/lib/usage';
import { sendUsage } from '@/lib/cloudflare-api';

let path = '/dashboard/pos';
jest.mock('next/navigation', () => ({ usePathname: () => path }));
jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken: async () => 't' }) }));
jest.mock('@/lib/cloudflare-api', () => ({ sendUsage: jest.fn(async () => {}) }));

const keys = () => (sendUsage as jest.Mock).mock.calls.map((c) => c[0]);
const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const volver = () => act(() => { document.dispatchEvent(new Event('visibilitychange')); });

beforeEach(() => {
  jest.useFakeTimers();
  (sendUsage as jest.Mock).mockClear();
  localStorage.clear();
  path = '/dashboard/pos';
});
afterEach(() => jest.useRealTimers());

it('cuenta la página tras 3 s, no si solo pasó de largo, y las herramientas al abrirlas', () => {
  const { rerender } = render(<UsageTracker />);
  wait(1000);
  path = '/dashboard/sales';
  rerender(<UsageTracker />);
  wait(3000);
  expect(keys()).toEqual(['/dashboard/sales']);
  act(() => recordTool('calculadora'));
  expect(keys()).toEqual(['/dashboard/sales', 'tool:calculadora']);
});

it('al volver a una página que quedó abierta solo cuenta de nuevo pasada media hora', () => {
  render(<UsageTracker />);
  wait(3000);
  volver();
  wait(3000);
  expect(keys()).toHaveLength(1);
  wait(31 * 60 * 1000);
  volver();
  wait(3000);
  expect(keys()).toHaveLength(2);
});

it('no cuenta en un navegador excluido', () => {
  localStorage.setItem('posib_no_track', '1');
  render(<UsageTracker />);
  wait(5000);
  expect(keys()).toEqual([]);
});
