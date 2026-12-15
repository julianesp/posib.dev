/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { NequiQrButton } from '../pos/nequi-qr-button';

describe('NequiQrButton', () => {
  it('es un círculo con la N de Nequi que abre el QR', () => {
    const onOpen = jest.fn();
    render(<NequiQrButton onOpen={onOpen} />);
    const button = screen.getByRole('button', {
      name: 'Cobrar con Nequi: mostrar el QR al cliente',
    });
    expect(button).toHaveTextContent('N');
    expect(button).toHaveClass('rounded-full');
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
