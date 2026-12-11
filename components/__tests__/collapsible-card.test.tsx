/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../config/collapsible-card';

const sample = (props: { defaultOpen?: boolean; summary?: string } = {}) => (
  <div id="mi-tarjeta">
    <Card {...props}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span>icono</span>
          Alertas por Telegram
        </CardTitle>
        <CardDescription>Recibe un aviso cuando algo venza.</CardDescription>
      </CardHeader>
      <CardContent>
        <input aria-label="dato" />
      </CardContent>
    </Card>
  </div>
);

afterEach(() => {
  window.location.hash = '';
});

describe('tarjeta desplegable', () => {
  it('cerrada por defecto: solo se ve el título', () => {
    render(sample());
    const toggle = screen.getByRole('button', { name: /Alertas por Telegram/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Recibe un aviso cuando algo venza.')).not.toBeVisible();
    expect(screen.getByLabelText('dato')).not.toBeVisible();
  });

  it('al tocar el título se abre y muestra la descripción y el contenido', () => {
    render(sample());
    fireEvent.click(screen.getByRole('button', { name: /Alertas por Telegram/ }));

    expect(screen.getByRole('button', { name: /Alertas por Telegram/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Recibe un aviso cuando algo venza.')).toBeVisible();
    expect(screen.getByLabelText('dato')).toBeVisible();
  });

  it('defaultOpen la deja abierta', () => {
    render(sample({ defaultOpen: true }));
    expect(screen.getByLabelText('dato')).toBeVisible();
  });

  it('muestra el estado a la derecha del título', () => {
    render(sample({ summary: 'Conectado' }));
    expect(screen.getByText('Conectado')).toBeVisible();
  });

  it('cerrada no desmonta el contenido: lo escrito se conserva', () => {
    render(sample({ defaultOpen: true }));
    fireEvent.change(screen.getByLabelText('dato'), { target: { value: 'hola' } });

    fireEvent.click(screen.getByRole('button', { name: /Alertas por Telegram/ })); // cierra
    fireEvent.click(screen.getByRole('button', { name: /Alertas por Telegram/ })); // abre

    expect(screen.getByLabelText('dato')).toHaveValue('hola');
  });

  it('se abre sola si la dirección apunta al contenedor que la envuelve', () => {
    window.location.hash = '#mi-tarjeta';
    render(sample());
    expect(screen.getByLabelText('dato')).toBeVisible();
  });

  it('una dirección que apunta a otra cosa no la abre', () => {
    window.location.hash = '#otra-cosa';
    render(sample());
    expect(screen.getByLabelText('dato')).not.toBeVisible();
  });

  it('un hash raro no rompe nada', () => {
    window.location.hash = '#a"]b';
    expect(() => render(sample())).not.toThrow();
  });
});
