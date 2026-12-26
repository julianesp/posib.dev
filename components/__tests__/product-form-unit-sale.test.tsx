/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProductForm } from '../products/product-form';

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
  updateProduct: jest.fn(),
  createCategory: jest.fn(),
  createSupplier: jest.fn(),
}));

const sectionToggle = () => screen.getByRole('button', { name: /Venta por Unidades \(Opcional\)/ });

describe('Formulario de producto: Venta por Unidades desplegable', () => {
  it('al crear un producto la sección está cerrada y se abre al tocarla', async () => {
    render(<ProductForm />);
    await waitFor(() => expect(sectionToggle()).toBeInTheDocument());

    expect(sectionToggle()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Permitir venta por unidades sueltas')).not.toBeVisible();

    fireEvent.click(sectionToggle());
    expect(sectionToggle()).toHaveAttribute('aria-expanded', 'true');
    const checkbox = screen.getByLabelText('Permitir venta por unidades sueltas');
    expect(checkbox).toBeVisible();

    // Marcar la casilla sigue mostrando los campos de siempre.
    fireEvent.click(checkbox);
    expect(screen.getByLabelText('Nombre del Paquete *')).toBeVisible();
  });

  it('al editar un producto que ya se vende por unidades, abre sola y lo dice', async () => {
    render(
      <ProductForm
        productId="p1"
        initialData={{
          name: 'Huevos',
          cost_price: 400,
          sale_price: 15000,
          stock: 2,
          min_stock: 1,
          sell_by_unit: true,
          units_per_package: 30,
          unit_name: 'huevo',
          package_name: 'cubeta',
        }}
      />,
    );
    await waitFor(() => expect(sectionToggle()).toBeInTheDocument());

    expect(sectionToggle()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Activada')).toBeVisible();
    expect(screen.getByLabelText('Nombre del Paquete *')).toHaveValue('cubeta');

    // Cerrada no borra lo escrito.
    fireEvent.click(sectionToggle());
    expect(screen.getByLabelText('Nombre del Paquete *')).not.toBeVisible();
    expect(screen.getByLabelText('Nombre del Paquete *')).toHaveValue('cubeta');
  });
});
