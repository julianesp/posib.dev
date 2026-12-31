/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AyudaPanel } from '../ayuda/AyudaPanel';
import { PUNTOS } from '@/lib/ayuda/ayuda';
import { getUserProfile } from '@/lib/cloudflare-api';

const getToken = jest.fn();
const openCenter = jest.fn();
jest.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken }) }));
jest.mock('@/components/guide/GuideProvider', () => ({ useGuide: () => ({ openCenter }) }));
jest.mock('@/lib/cloudflare-api', () => ({ getUserProfile: jest.fn(), getSelectedTenantId: () => 't1' }));
jest.mock('@/lib/cloudflare-subscription-helpers', () => ({ hasAIAccess: () => true }));

jest.mock('@/lib/cloudflare-credit-helpers', () => ({
  getDebtorCustomers: jest.fn(async () => [{ name: 'Ana', current_debt: 5000 }, { name: 'Luis', current_debt: 20000 }]),
}));

const perfil = getUserProfile as jest.Mock;
const buscador = () => screen.getByLabelText('Escribe tu duda');

describe('AyudaPanel', () => {
  it('muestra primero las preguntas de la ventana y busca sin IA', async () => {
    perfil.mockResolvedValue({});
    render(<AyudaPanel {...PUNTOS.cerrarCaja} onClose={jest.fn()} />);
    expect(await screen.findByText(PUNTOS.cerrarCaja.preguntas[0])).toBeInTheDocument();
    fireEvent.change(buscador(), { target: { value: 'anular venta fiada' } });
    expect(screen.getByText('¿Si anulo una venta fiada, se borra la deuda del cliente?')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preguntar a la IA' })).toBeNull();
    expect(screen.getByRole('link', { name: /soporte/ })).toHaveAttribute('href', expect.stringContaining('anular%20venta%20fiada'));
  });

  it('«tengo clientes que me han fiado?» se contesta con los datos, sin IA', async () => {
    perfil.mockResolvedValue({});
    render(<AyudaPanel tema="ventas" preguntas={[]} onClose={jest.fn()} />);
    fireEvent.change(buscador(), { target: { value: 'tengo clientes que me han fiado?' } });
    expect(await screen.findByText(/2 clientes te deben.*25\.000/)).toBeInTheDocument();
    expect(screen.getByText('Luis')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver Deudores' })).toHaveAttribute('href', '/dashboard/debtors');
  });

  it('con clave de Gemini deja preguntar y muestra la respuesta sin HTML', async () => {
    perfil.mockResolvedValue({ gemini_api_key: 'k' });
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ sabe: true, respuesta: 'Toca **Anular** <img src=x>' }) });
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<AyudaPanel tema="ventas" preguntas={[]} onClose={jest.fn()} />);
    fireEvent.change(buscador(), { target: { value: 'cómo anulo' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Preguntar a la IA' }));
    await waitFor(() => expect(screen.getByText(/Puede equivocarse/)).toBeInTheDocument());
    expect(document.querySelector('img')).toBeNull();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ pregunta: 'cómo anulo', tema: 'ventas' });
  });
});
