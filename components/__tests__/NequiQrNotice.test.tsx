/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { NequiQrNotice } from '../pos/nequi-qr-notice';

jest.mock('@/lib/cloudflare-api', () => ({ getSelectedTenantId: () => 'tienda-1' }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('NequiQrNotice', () => {
  it('avisa que la N sirve para cobrar con Nequi', () => {
    render(<NequiQrNotice hasQr />);
    expect(screen.getByText('Nuevo: cobra con Nequi')).toBeInTheDocument();
    expect(screen.getByText(/Toca la N para mostrarle tu QR/)).toBeInTheDocument();
  });

  it('a la tienda sin QR le dice que lo suba en Configuración', () => {
    render(<NequiQrNotice hasQr={false} />);
    expect(screen.getByText(/sube el QR de tu Nequi en Configuración/)).toBeInTheDocument();
  });

  it('«Seguir viendo» lo cierra solo por esta visita', () => {
    const { unmount } = render(<NequiQrNotice hasQr />);
    fireEvent.click(screen.getByRole('button', { name: 'Seguir viendo' }));
    expect(screen.queryByText('Nuevo: cobra con Nequi')).not.toBeInTheDocument();
    unmount();

    // Misma visita: no vuelve
    const second = render(<NequiQrNotice hasQr />);
    expect(screen.queryByText('Nuevo: cobra con Nequi')).not.toBeInTheDocument();
    second.unmount();

    // Otra visita (sesión nueva): vuelve a salir
    sessionStorage.clear();
    render(<NequiQrNotice hasQr />);
    expect(screen.getByText('Nuevo: cobra con Nequi')).toBeInTheDocument();
  });

  it('«No mostrar más» no lo vuelve a mostrar', () => {
    const { unmount } = render(<NequiQrNotice hasQr />);
    fireEvent.click(screen.getByRole('button', { name: 'No mostrar más' }));
    unmount();
    sessionStorage.clear();
    render(<NequiQrNotice hasQr />);
    expect(screen.queryByText('Nuevo: cobra con Nequi')).not.toBeInTheDocument();
  });
});
