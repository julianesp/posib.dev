/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { NequiQrInline } from '../pos/nequi-qr-inline';

const QR = 'https://res.cloudinary.com/demo/image/upload/qr.png';

describe('NequiQrInline', () => {
  it('muestra el QR y el total que va sumando el carrito', () => {
    render(
      <NequiQrInline
        qrUrl={QR}
        total={12500}
        visible
        onOpen={() => {}}
        onToggle={() => {}}
      />
    );
    expect(screen.getByAltText('QR de Nequi para pagar')).toBeInTheDocument();
    expect(screen.getByText('Paga con Nequi')).toBeInTheDocument();
    expect(screen.getByText(/12\.500/)).toBeInTheDocument();
  });

  it('abre el QR en grande al tocar la imagen o el enlace', () => {
    const onOpen = jest.fn();
    render(
      <NequiQrInline qrUrl={QR} total={5000} visible onOpen={onOpen} onToggle={() => {}} />
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Ver el QR de Nequi en grande para el cliente' })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ver en grande y cobrar' }));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('se puede ocultar y volver a mostrar', () => {
    const onToggle = jest.fn();
    const { rerender } = render(
      <NequiQrInline qrUrl={QR} total={5000} visible onOpen={() => {}} onToggle={onToggle} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar QR de Nequi' }));
    expect(onToggle).toHaveBeenLastCalledWith(false);

    rerender(
      <NequiQrInline qrUrl={QR} total={5000} visible={false} onOpen={() => {}} onToggle={onToggle} />
    );
    expect(screen.queryByAltText('QR de Nequi para pagar')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar QR de Nequi' }));
    expect(onToggle).toHaveBeenLastCalledWith(true);
  });
});
