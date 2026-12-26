/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { PriceListToggle } from '../pos/price-list-toggle';
import { PriceListsFields } from '../config/price-lists-config';

jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken: jest.fn(async () => 'token') }) }));
jest.mock('@/lib/cloudflare-api', () => ({ getUserProfile: jest.fn(), updateUserProfile: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

describe('Punto de venta: elegir lista de precios', () => {
  it('marca la lista activa y avisa al elegir la otra', () => {
    const onChange = jest.fn();
    render(<PriceListToggle value={1} onChange={onChange} />);
    expect(screen.getByRole('radio', { name: /Lista 1/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: /Lista 1/ }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: /Lista 2/ }));
    expect(onChange).toHaveBeenCalledWith(2);
  });
});

describe('Configuración: Listas de precios', () => {
  it('muestra cómo quedan los precios de la Lista 2', () => {
    render(<PriceListsFields value="10" onChange={() => {}} />);
    expect(screen.getByTestId('price-lists-example')).toHaveTextContent('Lista 2 $ 2.800');
    expect(screen.getByTestId('price-lists-example')).toHaveTextContent('Lista 2 $ 11.000');
  });
});
