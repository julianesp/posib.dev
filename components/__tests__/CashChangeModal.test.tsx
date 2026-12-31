/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { CashChangeModal } from '../pos/cash-change-modal';
import { VOICE_KEY } from '@/lib/sale-sounds';
import { speak, stopSpeaking } from '@/lib/a11y-audio';

jest.mock('@/lib/a11y-audio', () => ({
  canSpeak: () => true,
  speak: jest.fn(() => true),
  stopSpeaking: jest.fn(),
}));

const speakMock = speak as jest.Mock;

/** Botón de un billete o moneda ("Billete de $ 20.000", el espacio puede ser duro). */
const cash = (kind: 'Billete' | 'Moneda', amount: string) =>
  screen.getByRole('button', { name: new RegExp(`^${kind} de \\$\\s${amount.replace('.', '\\.')}$`) });

function open(total = 60000) {
  return render(<CashChangeModal isOpen total={total} onClose={jest.fn()} onCharge={jest.fn()} />);
}

describe('CashChangeModal: ayuda del cambio sin tener que leer', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    speakMock.mockClear();
    (stopSpeaking as jest.Mock).mockClear();
    localStorage.clear();
  });
  afterEach(() => jest.useRealTimers());

  it('al abrir dice qué hacer', () => {
    open();
    expect(speakMock).toHaveBeenCalledWith('Toque los billetes y monedas que le dio el cliente.');
  });

  it('dice el billete tocado y luego cuánto devolver, con el billete dibujado', () => {
    const { container } = open(60000);
    fireEvent.click(cash('Billete', '50.000'));
    fireEvent.click(cash('Billete', '20.000'));
    expect(speakMock).toHaveBeenLastCalledWith('20.000');
    act(() => {
      jest.advanceTimersByTime(1200);
    });
    expect(speakMock).toHaveBeenLastCalledWith(
      'Le dieron 70.000 pesos. Devuelva 10.000 pesos. Puede dar un billete de 10.000.',
    );
    const result = document.querySelector('[data-result]');
    expect(result).toHaveAttribute('data-result', 'devolver');
    // Dos billetes de $5.000 se dibujan dos veces, no "2 ×"
    const pile = document.querySelector('[data-option="2"] [data-pile="5000x2"]');
    expect(pile?.querySelectorAll('[data-cash="5000"]')).toHaveLength(2);
    expect(container).toBeTruthy();
  });

  it('el parlante repite y el botón de arriba apaga la voz', () => {
    open(60000);
    fireEvent.click(cash('Billete', '100.000'));
    speakMock.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Escuchar otra vez' }));
    expect(speakMock).toHaveBeenCalledWith(expect.stringContaining('Devuelva 40.000 pesos'));

    fireEvent.click(screen.getByRole('button', { name: 'Apagar la voz' }));
    expect(localStorage.getItem(VOICE_KEY)).toBe('off');
    speakMock.mockClear();
    fireEvent.click(cash('Moneda', '500'));
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(speakMock).not.toHaveBeenCalled();
    // Con la voz apagada, tocar una forma de devolver tampoco habla.
    fireEvent.click(document.querySelector('[data-option="2"]')!);
    expect(speakMock).not.toHaveBeenCalled();
  });

  it('si falta plata se marca en rojo y no deja cobrar', () => {
    open(60000);
    fireEvent.click(cash('Billete', '20.000'));
    expect(document.querySelector('[data-result]')).toHaveAttribute('data-result', 'falta');
    expect(screen.getByRole('button', { name: /Cobrar/ })).toBeDisabled();
  });
});
