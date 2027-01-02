/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { UnitSelectorModal } from '../pos/unit-selector-modal';
import type { Product } from '@/lib/types';

const huevos = (stock: number, extra = {}) => ({
  id: 'p', name: 'Huevos ', stock, sale_price: 15000, sell_by_unit: true, units_per_package: 30,
  unit_name: 'Huevo', package_name: 'Cubeta', price_per_unit: 500, ...extra,
}) as unknown as Product;

const abrir = (product: Product, cartUnits = 0) => {
  const onConfirm = jest.fn();
  render(<UnitSelectorModal product={product} isOpen cartUnits={cartUnits} onClose={jest.fn()} onConfirm={onConfirm} />);
  return onConfirm;
};
const cubeta = () => screen.getByRole('button', { name: /^Cubeta/ }) as HTMLButtonElement;
const suelto = () => screen.getByRole('button', { name: /^Huevo suelto/ }) as HTMLButtonElement;
const agregar = () => screen.getByRole('button', { name: 'Agregar al carrito' }) as HTMLButtonElement;

it('con cubetas completas: la elegida va en blanco y la otra en negro, y se invierten al cambiar', () => {
  const onConfirm = abrir(huevos(2));
  expect(cubeta().className).toContain('text-white');
  expect(cubeta().className).not.toContain('text-black');
  expect(suelto().className).toContain('text-black');
  fireEvent.click(suelto());
  expect(suelto().className).toContain('text-white');
  expect(cubeta().className).toContain('text-black');
  expect(screen.queryByText(/para poder vender/)).toBeNull();
  fireEvent.click(agregar());
  expect(onConfirm).toHaveBeenCalledWith(1, true);
});

it('si no alcanza para una cubeta, la apaga, avisa cuántos faltan y vende suelto', () => {
  const onConfirm = abrir(huevos(18 / 30));
  expect(cubeta().disabled).toBe(true);
  expect(screen.getByRole('status').textContent).toBe(
    'Faltan 12 huevos para poder vender por cubeta. Quedan 18 para vender por huevo.'
  );
  fireEvent.click(agregar());
  expect(onConfirm).toHaveBeenCalledWith(1, true);
});

it('con 29 huevos falta uno (sin perder otro por los decimales)', () => {
  abrir(huevos(29 / 30));
  expect(screen.getByRole('status').textContent).toContain('Falta 1 huevo para poder vender por cubeta. Quedan 29');
});

it('descuenta lo que ya está en el carrito', () => {
  abrir(huevos(1), 6);
  expect(cubeta().disabled).toBe(true);
  expect(screen.getByRole('status').textContent).toContain('Faltan 6 huevos');
  expect(screen.getByRole('status').textContent).toContain('Ya hay 6 en el carrito.');
});

it('sin huevos no deja agregar', () => {
  abrir(huevos(0));
  expect(screen.getByRole('status').textContent).toBe('No quedan huevos para vender.');
  expect(suelto().disabled && agregar().disabled).toBe(true);
});

it('si el producto no lleva inventario, deja vender por cubeta', () => {
  abrir(huevos(0, { track_inventory: 0 }));
  expect(cubeta().disabled).toBe(false);
  expect(screen.queryByRole('status')).toBeNull();
});
