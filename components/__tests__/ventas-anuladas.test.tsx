/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SwalOriginal from 'sweetalert2';
import SalesPage from '@/app/dashboard/sales/page';
import { deleteSale, getSales } from '@/lib/cloudflare-api';

const getToken = jest.fn();
jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken }), useUser: () => ({ user: null }) }));
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
jest.mock('@/components/dashboard/page-glossary', () => ({ PageGlossary: () => null }));
jest.mock('@/components/sales/invoice-modal', () => ({ InvoiceModal: () => null }));
jest.mock('@/components/sales/payment-method-report', () => ({ PaymentMethodReport: () => null }));
jest.mock('@/lib/excel-export', () => ({}));
jest.mock('@/lib/ayuda/ayuda', () => ({ ayudaHtml: () => '' }));
jest.mock('@/lib/sweetalert', () => ({ __esModule: true, default: { success: jest.fn(), warning: jest.fn(), error: jest.fn() } }));
jest.mock('sweetalert2', () => ({ __esModule: true, default: { fire: jest.fn() } }));
jest.mock('@/lib/cloudflare-api', () => ({
  getSales: jest.fn(),
  deleteSale: jest.fn(async () => undefined),
  getProducts: jest.fn(async () => []),
  getCustomers: jest.fn(async () => []),
  getAllUserProfiles: jest.fn(async () => []),
  getUserProfile: jest.fn(async () => ({})),
  getCreditPaymentsInRange: jest.fn(async () => []),
  voidSale: jest.fn(),
}));

const venta = (n: number, status: string) => ({
  id: `v${n}`, sale_number: `VTA-${n}`, status, total: 1000 * n, payment_method: 'efectivo',
  payment_status: 'pagado', points_earned: 5, cashier_id: 'c', created_at: '2026-12-31T15:00:00Z', items: [],
});
const activa = venta(1, 'completada');
const anuladas = [venta(2, 'cancelada'), venta(3, 'cancelada')];
const fire = SwalOriginal.fire as jest.Mock;
// La tabla y las tarjetas del celular se dibujan a la vez (las separa el CSS).
const enLista = (numero: string) => screen.queryAllByText(numero).length > 0;

beforeEach(() => {
  jest.clearAllMocks();
  (getSales as jest.Mock).mockResolvedValue([activa, ...anuladas]);
});

const filtrar = async () => {
  render(<SalesPage />);
  fireEvent.click((await screen.findAllByRole('button', { name: 'Ver solo anuladas (2)' }))[0]);
};

describe('Ventas: filtro de anuladas', () => {
  it('muestra solo las anuladas y vuelve a mostrar todas', async () => {
    await filtrar();
    expect(enLista('VTA-1')).toBe(false);
    expect(enLista('VTA-2')).toBe(true);
    expect(enLista('VTA-3')).toBe(true);
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver todas las ventas' })[0]);
    expect(enLista('VTA-1')).toBe(true);
  });

  it('elimina solo las anuladas, sin decir que cambia el inventario, y vuelve a la lista', async () => {
    fire.mockResolvedValue({ isConfirmed: true });
    await filtrar();
    (getSales as jest.Mock).mockResolvedValue([activa]);
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar las 2 anuladas' }));
    await waitFor(() => expect(deleteSale).toHaveBeenCalledTimes(2));
    expect((deleteSale as jest.Mock).mock.calls.map((c) => c[0]).sort()).toEqual(['v2', 'v3']);
    const aviso = fire.mock.calls[0][0];
    expect(aviso.title).toBe('¿Eliminar 2 ventas anuladas?');
    expect(aviso.html).toContain('No cambia el inventario');
    expect(aviso.html).not.toContain('puntos totales');
    await waitFor(() => expect(enLista('VTA-1')).toBe(true));
    expect(screen.queryByText(/Viendo solo las anuladas/)).toBeNull();
  });

  it('si se cancela no borra nada', async () => {
    fire.mockResolvedValue({ isConfirmed: false });
    await filtrar();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar las 2 anuladas' }));
    await waitFor(() => expect(fire).toHaveBeenCalled());
    expect(deleteSale).not.toHaveBeenCalled();
  });

  it('«seleccionar todas» marca solo las que se ven', async () => {
    await filtrar();
    fireEvent.click(screen.getByTitle('Seleccionar todas'));
    expect(screen.getByText('2 venta(s) seleccionada(s)')).toBeInTheDocument();
  });

  it('sin anuladas no aparece el filtro', async () => {
    (getSales as jest.Mock).mockResolvedValue([activa]);
    render(<SalesPage />);
    await waitFor(() => expect(enLista('VTA-1')).toBe(true));
    expect(screen.queryByRole('button', { name: /anuladas/ })).toBeNull();
  });
});
