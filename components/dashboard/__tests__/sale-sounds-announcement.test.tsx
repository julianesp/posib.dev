/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { SOUNDS_ANNOUNCEMENT_KEY, SaleSoundsAnnouncement } from '../sale-sounds-announcement';
import { SaleSoundsConfig } from '@/components/config/sale-sounds-config';
import { SOUNDS_OFF, getSaleSounds, setSaleSounds } from '@/lib/sale-sounds';
import { getA11yPrefs, setA11yPrefs } from '@/lib/a11y';

const wait = (ms = 6000) => act(() => void jest.advanceTimersByTime(ms));

describe('Voz y sonidos al vender', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2027-01-05T10:00:00-05:00'));
    localStorage.clear();
  });
  afterEach(() => jest.useRealTimers());

  it('de fábrica conserva lo que ya sonaba', () => {
    expect(getSaleSounds()).toEqual({ cashVoice: true, cameraBeep: true, speakTotal: false, posSounds: false });
  });

  it('apagar todo no toca las demás ayudas de accesibilidad', () => {
    setA11yPrefs({ ...getA11yPrefs(), contrast: true, speakTotal: true });
    setSaleSounds(SOUNDS_OFF);
    expect(getSaleSounds()).toEqual(SOUNDS_OFF);
    expect(getA11yPrefs().contrast).toBe(true);
  });

  it('el aviso apaga los sonidos y no vuelve a salir', () => {
    const { unmount } = render(<SaleSoundsAnnouncement />);
    wait();
    fireEvent.click(screen.getByRole('button', { name: 'Apagarlos' }));
    expect(getSaleSounds()).toEqual(SOUNDS_OFF);
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();
    setSaleSounds({ cashVoice: true });
    render(<SaleSoundsAnnouncement />);
    wait();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('«Dejarlos así» no cambia nada y queda visto', () => {
    render(<SaleSoundsAnnouncement />);
    wait();
    fireEvent.click(screen.getByRole('button', { name: 'Dejarlos así' }));
    expect(getSaleSounds().cashVoice).toBe(true);
    expect(localStorage.getItem(SOUNDS_ANNOUNCEMENT_KEY)).toBe('1');
  });

  it('espera a que se cierre otro modal', () => {
    const other = document.createElement('div');
    other.setAttribute('data-blocking-modal', '');
    document.body.appendChild(other);
    render(<SaleSoundsAnnouncement />);
    wait(10000);
    expect(screen.queryByRole('dialog')).toBeNull();
    other.remove();
    wait();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('no sale si ya están apagados', () => {
    setSaleSounds(SOUNDS_OFF);
    render(<SaleSoundsAnnouncement />);
    wait();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Configuración enciende y apaga cada uno', () => {
    render(<SaleSoundsConfig />);
    fireEvent.click(screen.getByRole('button', { name: /Voz y sonidos al vender/ }));
    fireEvent.click(screen.getByRole('switch', { name: 'Voz en «¿Con cuánto paga?»' }));
    expect(getSaleSounds().cashVoice).toBe(false);
    fireEvent.click(screen.getByRole('switch', { name: 'Decir el total de la venta' }));
    expect(getSaleSounds().speakTotal).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Apagar todos' }));
    expect(getSaleSounds()).toEqual(SOUNDS_OFF);
  });
});
