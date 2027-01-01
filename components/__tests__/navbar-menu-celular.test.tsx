/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import NavbarRueda from '../landing/NavbarRueda';

jest.mock('next/navigation', () => ({ usePathname: () => '/' }));
// La barra trae el logo animado y el menú de accesibilidad; aquí no hacen falta.
jest.mock('@/components/brand/posib-logo', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/a11y/AccessibilityMenu', () => ({ AccessibilityMenu: () => null }));

/** Simula el ancho de pantalla: true = celular (menos de 768 px). */
function setMobile(mobile: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query.includes('max-width: 767px') ? mobile : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
}

const hamburger = () => screen.getByRole('button', { name: /abrir menú/i });

afterEach(() => {
  document.body.style.overflow = '';
});

describe('menú de la barra en el celular', () => {
  beforeEach(() => setMobile(true));

  it('cerrado no se puede tocar ni lo lee el lector de pantalla', () => {
    render(<NavbarRueda />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Precios' })).not.toBeInTheDocument();
  });

  it('al tocar la hamburguesa abre el panel con los enlaces en orden', () => {
    render(<NavbarRueda />);
    fireEvent.click(hamburger());

    const panel = screen.getByRole('dialog', { name: 'Menú principal' });
    const nombres = within(panel)
      .getAllByRole('link')
      .map((a) => a.textContent?.trim());
    expect(nombres).toEqual([
      'Cómo se usa',
      'Tienda online',
      'Precios',
      'Preguntas frecuentes',
      'Crear cuenta gratis',
      'Entrar',
    ]);
    // La hamburguesa ahora dice "Cerrar menú".
    expect(screen.queryByRole('button', { name: /abrir menú/i })).not.toBeInTheDocument();
  });

  it('cada enlace lleva su turno para entrar uno tras otro', () => {
    render(<NavbarRueda />);
    fireEvent.click(hamburger());
    const items = within(screen.getByRole('dialog'))
      .getAllByRole('link')
      .map((a) => a.parentElement?.style.getPropertyValue('--i'));
    expect(items).toEqual(['0', '1', '2', '3', '4', '5']);
  });

  it('va en el cuerpo de la página, por encima de la barra', () => {
    const { container } = render(<NavbarRueda />);
    fireEvent.click(hamburger());
    const panel = screen.getByRole('dialog');
    expect(container.contains(panel)).toBe(false);
    expect(document.body.contains(panel)).toBe(true);
  });

  it('el foco pasa al botón de cerrar y la página de atrás no se mueve', () => {
    render(<NavbarRueda />);
    fireEvent.click(hamburger());
    const panel = screen.getByRole('dialog');
    expect(within(panel).getByRole('button', { name: 'Cerrar menú' })).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('se cierra con el botón de cerrar y el foco vuelve a la hamburguesa', () => {
    render(<NavbarRueda />);
    fireEvent.click(hamburger());
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar menú' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(hamburger()).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('se cierra con Esc', () => {
    render(<NavbarRueda />);
    fireEvent.click(hamburger());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(hamburger()).toHaveFocus();
  });

  it('se cierra al tocar fuera del panel', () => {
    render(<NavbarRueda />);
    fireEvent.click(hamburger());
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('se cierra al elegir un enlace', () => {
    render(<NavbarRueda />);
    fireEvent.click(hamburger());
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Precios' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('con Tab el foco da la vuelta dentro del panel', () => {
    render(<NavbarRueda />);
    fireEvent.click(hamburger());
    const panel = screen.getByRole('dialog');
    const entrar = within(panel).getByRole('link', { name: 'Entrar' });
    entrar.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(within(panel).getByRole('button', { name: 'Cerrar menú' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(entrar).toHaveFocus();
  });
});

describe('menú de la barra en el computador', () => {
  beforeEach(() => setMobile(false));

  it('sigue siendo la lista debajo del botón, sin panel lateral', () => {
    render(<NavbarRueda />);
    fireEvent.click(hamburger());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Precios' })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });
});
