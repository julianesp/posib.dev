/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeToggle } from '../HourTheme';
import NavbarRueda from '../landing/NavbarRueda';
import { THEME_KEY, THEME_MODE_KEY } from '@/lib/theme';

let mockPathname = '/dashboard';
jest.mock('next/navigation', () => ({ usePathname: () => mockPathname }));
// La barra pública trae el logo animado y el menú de accesibilidad; aquí no hacen falta.
jest.mock('@/components/brand/posib-logo', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/a11y/AccessibilityMenu', () => ({ AccessibilityMenu: () => null }));

const openMenu = () => {
  fireEvent.click(screen.getByRole('button', { name: /tema de la pantalla/i }));
  return screen.getByRole('menu', { name: 'Tema de la pantalla' });
};

beforeEach(() => {
  mockPathname = '/dashboard';
  localStorage.clear();
});

describe('ThemeToggle (botón de tema)', () => {
  it('al tocarlo muestra las tres opciones de modo', () => {
    render(<ThemeToggle />);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    openMenu();

    expect(screen.getByRole('menuitemradio', { name: /según la hora/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: /siempre claro/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: /siempre oscuro/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /tema de la pantalla/i })).toHaveAttribute('aria-expanded', 'true');
  });

  it('marca el modo guardado', () => {
    localStorage.setItem(THEME_MODE_KEY, 'dark');
    render(<ThemeToggle />);
    openMenu();
    expect(screen.getByRole('menuitemradio', { name: /siempre oscuro/i })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitemradio', { name: /según la hora/i })).toHaveAttribute('aria-checked', 'false');
  });

  it('elegir "Siempre oscuro" lo guarda y cierra el menú', () => {
    render(<ThemeToggle />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitemradio', { name: /siempre oscuro/i }));

    expect(localStorage.getItem(THEME_MODE_KEY)).toBe('dark');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('elegir "Según la hora" quita el modo fijo', () => {
    localStorage.setItem(THEME_MODE_KEY, 'light');
    render(<ThemeToggle />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitemradio', { name: /según la hora/i }));
    expect(localStorage.getItem(THEME_MODE_KEY)).toBeNull();
  });

  it('"solo por ahora" aparece solo en automático y guarda el cambio puntual', () => {
    render(<ThemeToggle />);
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /solo por ahora/i }));
    expect(localStorage.getItem(THEME_KEY)).not.toBeNull();
    expect(localStorage.getItem(THEME_MODE_KEY)).toBeNull();

    act(() => {
      localStorage.setItem(THEME_MODE_KEY, 'light');
      window.dispatchEvent(new Event('posib-theme-change'));
    });
    openMenu();
    expect(screen.queryByRole('menuitem', { name: /solo por ahora/i })).not.toBeInTheDocument();
  });

  it('se cierra con Esc y devuelve el foco al botón', () => {
    render(<ThemeToggle />);
    openMenu();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /tema de la pantalla/i })).toHaveFocus();
  });

  it('se cierra al tocar fuera, pero no al tocar dentro', () => {
    render(
      <>
        <ThemeToggle />
        <p>afuera</p>
      </>
    );
    const menu = openMenu();
    fireEvent.touchStart(menu);
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.touchStart(screen.getByText('afuera'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('un segundo toque en el botón cierra el menú', () => {
    render(<ThemeToggle />);
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: /tema de la pantalla/i }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('en celular el panel va fijo de lado a lado bajo el botón', () => {
    render(<ThemeToggle />);
    const menu = openMenu();
    expect(menu).toHaveClass('fixed', 'inset-x-3', 'sm:absolute', 'sm:right-0');
  });

  it('las flechas mueven el foco entre las opciones', () => {
    render(<ThemeToggle />);
    const menu = openMenu();
    // Abre con el foco en la opción elegida ("Según la hora").
    expect(screen.getByRole('menuitemradio', { name: /según la hora/i })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitemradio', { name: /siempre claro/i })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(screen.getByRole('menuitemradio', { name: /según la hora/i })).toHaveFocus();
  });

  it('también funciona con los colores de la página pública', () => {
    mockPathname = '/';
    render(<ThemeToggle variant="landing" />);
    openMenu();
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(3);
  });

  it('no aparece en la tienda pública del comerciante', () => {
    mockPathname = '/store/mi-tienda';
    render(<ThemeToggle />);
    expect(screen.queryByRole('button', { name: /tema de la pantalla/i })).not.toBeInTheDocument();
  });
});

describe('barra de la página pública', () => {
  it('el botón de tema abre las opciones en lugar de cambiar de una', () => {
    mockPathname = '/';
    render(<NavbarRueda />);

    expect(screen.queryByRole('button', { name: /cambiar a modo/i })).not.toBeInTheDocument();
    openMenu();
    expect(screen.getByRole('menuitemradio', { name: /siempre oscuro/i })).toBeInTheDocument();
    // Tocar una opción no cambia nada más que el tema.
    fireEvent.click(screen.getByRole('menuitemradio', { name: /siempre oscuro/i }));
    expect(localStorage.getItem(THEME_MODE_KEY)).toBe('dark');
  });
});
