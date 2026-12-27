/**
 * @jest-environment jsdom
 */
import {
  getLastScanner,
  setLastScanner,
  LAST_SCANNER_KEY,
} from '../scanner-preference';

describe('scanner-preference', () => {
  beforeEach(() => localStorage.clear());

  it('devuelve null si nunca se ha usado un lector', () => {
    expect(getLastScanner()).toBeNull();
  });

  it('recuerda el lector USB y la cámara', () => {
    setLastScanner('usb');
    expect(getLastScanner()).toBe('usb');
    setLastScanner('camera');
    expect(getLastScanner()).toBe('camera');
  });

  it('ignora valores desconocidos guardados antes', () => {
    localStorage.setItem(LAST_SCANNER_KEY, 'bluetooth');
    expect(getLastScanner()).toBeNull();
  });

  it('no falla si el almacenamiento no está disponible', () => {
    const spy = jest
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('bloqueado');
      });
    expect(getLastScanner()).toBeNull();
    expect(() => setLastScanner('usb')).not.toThrow();
    spy.mockRestore();
  });
});
