/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent, act } from '@testing-library/react';
import OfflineSyncedSalesDialog, { OfflineSyncedSalesHost } from '../OfflineSyncedSalesDialog';
import { OFFLINE_SYNCED_EVENT, type SyncedSaleRecord } from '@/lib/offline-sales-report';

const registros: SyncedSaleRecord[] = [
  {
    localId: 'a', createdAt: 1_700_000_000_000, paymentMethod: 'efectivo', total: 7000,
    items: [{ name: 'Arroz Diana 500 g', quantity: 2, unitPrice: 3500, subtotal: 7000 }],
  },
  {
    localId: 'b', createdAt: 1_700_000_100_000, paymentMethod: 'nequi', total: 12500,
    items: [{ name: 'Aceite Girasol 1 L', quantity: 1, unitPrice: 12500, subtotal: 12500 }],
  },
];

describe('OfflineSyncedSalesDialog', () => {
  it('lista cada venta con sus productos al volver el internet', () => {
    render(<OfflineSyncedSalesDialog records={registros} pending={0} onClose={() => {}} />);
    expect(screen.getByText('Volvió el internet')).toBeTruthy();
    expect(screen.getByText(/2 × Arroz Diana 500 g/)).toBeTruthy();
    expect(screen.getByText(/1 × Aceite Girasol 1 L/)).toBeTruthy();
    expect(screen.getByText(/Se subieron 2 ventas/)).toBeTruthy();
  });

  it('avisa si alguna venta quedó pendiente', () => {
    render(<OfflineSyncedSalesDialog records={registros} pending={2} onClose={() => {}} />);
    expect(screen.getByText(/2 ventas más no se pudieron subir/)).toBeTruthy();
  });

  it('no se muestra si no hay ventas', () => {
    render(<OfflineSyncedSalesDialog records={[]} pending={0} onClose={() => {}} />);
    expect(screen.queryByText('Volvió el internet')).toBeNull();
  });

  it('el botón «Listo» lo cierra', () => {
    const onClose = jest.fn();
    render(<OfflineSyncedSalesDialog records={registros} pending={0} onClose={onClose} />);
    fireEvent.click(screen.getByText('Listo'));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('OfflineSyncedSalesHost', () => {
  it('abre la lista cuando el proveedor avisa que se subieron ventas', () => {
    render(<OfflineSyncedSalesHost />);
    expect(screen.queryByText('Volvió el internet')).toBeNull();
    act(() => {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_SYNCED_EVENT, { detail: { records: registros, pending: 0 } }),
      );
    });
    expect(screen.getByText('Volvió el internet')).toBeTruthy();
    expect(screen.getByText(/2 × Arroz Diana 500 g/)).toBeTruthy();
  });
});
