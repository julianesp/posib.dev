/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProductForm } from '../products/product-form';
import { getUserProfile, updateProduct } from '@/lib/cloudflare-api';

jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken: jest.fn(async () => 'token') }) }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), refresh: jest.fn() }),
}));
jest.mock('html5-qrcode', () => ({ Html5Qrcode: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() } }));
jest.mock('../products/image-uploader', () => ({ ImageUploader: () => null }));
jest.mock('@/lib/cloudflare-api', () => ({
  getCategories: jest.fn(async () => []),
  getSuppliers: jest.fn(async () => []),
  getProducts: jest.fn(async () => []),
  getUserProfile: jest.fn(async () => null),
  createProduct: jest.fn(),
  updateProduct: jest.fn(async () => ({})),
  createCategory: jest.fn(),
  createSupplier: jest.fn(),
}));

const profile = (extra: Record<string, unknown> = {}) => ({
  id: 'p1',
  subscription_status: 'trial',
  business_type: 'abarrotes',
  ...extra,
});

const product = {
  name: 'Gaseosa',
  cost_price: 2000,
  sale_price: 3000,
  stock: 5,
  min_stock: 1,
};

const sectionToggle = () => screen.queryByRole('button', { name: /Lista 2: por fuera y tienda online/ });

describe('Formulario de producto: Lista 2 de precios (por fuera y tienda online)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('sin la migración (el perfil no trae el aumento) no muestra la sección ni envía el campo', async () => {
    (getUserProfile as jest.Mock).mockResolvedValue(profile());
    render(<ProductForm productId="prod1" initialData={product} />);
    await waitFor(() => expect(getUserProfile).toHaveBeenCalled());
    expect(sectionToggle()).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Actualizar/ }));
    await waitFor(() => expect(updateProduct).toHaveBeenCalled());
    expect((updateProduct as jest.Mock).mock.calls[0][1]).not.toHaveProperty('online_price');
  });

  it('muestra el precio con el aumento de la tienda y guarda el precio propio', async () => {
    (getUserProfile as jest.Mock).mockResolvedValue(profile({ store_online_markup: 10 }));
    render(<ProductForm productId="prod1" initialData={product} />);
    await waitFor(() => expect(sectionToggle()).toBeInTheDocument());

    expect(sectionToggle()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(sectionToggle()!);
    expect(screen.getByTestId('online-price-result')).toHaveTextContent('3.300');

    fireEvent.change(screen.getByLabelText(/Precio Lista 2 propio/), { target: { value: '3800' } });
    expect(screen.getByTestId('online-price-result')).toHaveTextContent('3.800');

    fireEvent.click(screen.getByRole('button', { name: /^Actualizar/ }));
    await waitFor(() => expect(updateProduct).toHaveBeenCalled());
    expect((updateProduct as jest.Mock).mock.calls[0][1]).toMatchObject({ online_price: 3800, sale_price: 3000 });
  });

  it('un producto con precio propio abre la sección; borrarlo lo quita', async () => {
    (getUserProfile as jest.Mock).mockResolvedValue(profile({ store_online_markup: 0 }));
    render(<ProductForm productId="prod1" initialData={{ ...product, online_price: 3500 }} />);
    await waitFor(() => expect(sectionToggle()).toBeInTheDocument());
    expect(sectionToggle()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Precio propio')).toBeVisible();

    fireEvent.change(screen.getByLabelText(/Precio Lista 2 propio/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^Actualizar/ }));
    await waitFor(() => expect(updateProduct).toHaveBeenCalled());
    expect((updateProduct as jest.Mock).mock.calls[0][1]).toMatchObject({ online_price: null });
  });
});
