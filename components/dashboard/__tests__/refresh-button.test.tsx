/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { RefreshButton } from '../refresh-button';

const toastInfo = jest.fn();
jest.mock('sonner', () => ({ toast: { info: (...args: unknown[]) => toastInfo(...args) } }));

const setOnline = (value: boolean) =>
  Object.defineProperty(window.navigator, 'onLine', { value, configurable: true });

beforeEach(() => {
  jest.useFakeTimers();
  toastInfo.mockClear();
  setOnline(true);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('RefreshButton', () => {
  it('se anuncia como "Actualizar"', () => {
    render(<RefreshButton onReload={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeInTheDocument();
  });

  it('gira y luego recarga la página', () => {
    const onReload = jest.fn();
    render(<RefreshButton onReload={onReload} />);
    const button = screen.getByRole('button', { name: 'Actualizar' });

    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button.querySelector('svg')).toHaveClass('animate-spin');
    expect(onReload).not.toHaveBeenCalled();

    act(() => jest.advanceTimersByTime(150));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('no recarga dos veces con toques seguidos', () => {
    const onReload = jest.fn();
    render(<RefreshButton onReload={onReload} />);
    const button = screen.getByRole('button', { name: 'Actualizar' });

    fireEvent.click(button);
    fireEvent.click(button);
    act(() => jest.advanceTimersByTime(150));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('vuelve a quedar listo si la recarga se canceló', () => {
    render(<RefreshButton onReload={jest.fn()} />);
    const button = screen.getByRole('button', { name: 'Actualizar' });

    fireEvent.click(button);
    act(() => jest.advanceTimersByTime(150 + 4000));
    expect(button).not.toBeDisabled();
    expect(button.querySelector('svg')).not.toHaveClass('animate-spin');
  });

  it('sin internet avisa y no recarga', () => {
    setOnline(false);
    const onReload = jest.fn();
    render(<RefreshButton onReload={onReload} />);

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    act(() => jest.advanceTimersByTime(5000));
    expect(onReload).not.toHaveBeenCalled();
    expect(toastInfo).toHaveBeenCalledTimes(1);
  });
});
