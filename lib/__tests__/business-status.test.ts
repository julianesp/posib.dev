import { datosNegocio, estadoNegocio, limpiarDatos, promptConsejos } from '../business-status';
import type { Customer, Product, Sale } from '../cloudflare-api';

const NOW = new Date('2026-12-31T12:00:00-05:00').getTime();
const venta = (dias: number, total: number, extra = {}) =>
  ({ sale_number: 'VTA-1', status: 'completada', total, created_at: new Date(NOW - dias * 86_400_000).toISOString(), items: [{ product_id: 'p1', quantity: 2 }], ...extra }) as unknown as Sale;
const producto = (extra = {}) => ({ id: 'p1', name: 'Arroz', stock: 10, min_stock: 2, ...extra }) as unknown as Product;
const cliente = (current_debt: number) => ({ name: 'Ana Pérez', current_debt }) as unknown as Customer;
const pesos = (v: number) => `$${v}`;

beforeEach(() => jest.useFakeTimers().setSystemTime(NOW));
afterEach(() => jest.useRealTimers());

it('suma lo que cuenta: sin anuladas ni pedidos web sin confirmar, con fiado', () => {
  const d = datosNegocio(
    [venta(1, 100), venta(2, 50, { status: 'pendiente' }), venta(1, 999, { status: 'cancelada' }), venta(1, 999, { sale_number: 'WEB-1', status: 'pendiente' }), venta(45, 100), venta(70, 10)],
    [producto()], [cliente(0), cliente(20)], NOW);
  expect(d).toMatchObject({ vendido: 150, ventas: 2, cambio: 50, diasSinVender: 1, deudores: 1, teDeben: 20, agotados: 0, porAcabarse: 0 });
  expect(d.masVendidos).toEqual([{ nombre: 'Arroz', cantidad: 4 }]);
  expect(estadoNegocio(d, pesos).nivel).toBe('bien');
});

it('una tienda nueva no se compara con un mes que no existió', () => {
  expect(datosNegocio([venta(1, 100), venta(35, 5)], [], [], NOW).cambio).toBeNull();
});

it('avisa caída, agotados y mucho fiado', () => {
  const d = datosNegocio([venta(5, 50), venta(45, 100), venta(70, 1)], [producto({ stock: 0 })], [cliente(40)], NOW);
  const e = estadoNegocio(d, pesos);
  expect(e.nivel).toBe('cuidado');
  expect(e.puntos.map((p) => p.texto)).toEqual([
    'Vendiste 50% menos que los 30 días anteriores.', 'Llevas 5 días sin registrar ventas.', '1 cliente te debe $40.', '1 producto agotado.',
  ]);
});

it('sin ventas invita a vender', () => {
  const d = datosNegocio([], [], [], NOW);
  expect(d.diasSinVender).toBeNull();
  expect(estadoNegocio(d, pesos).nivel).toBe('sin-ventas');
});

it('a la IA no le llegan clientes ni campos de más', () => {
  const limpio = limpiarDatos({ ventas: 3, vendido: 'x', cliente: 'Ana Pérez', masVendidos: [{ nombre: 'Pan\n<b>', cantidad: 1 }] })!;
  expect(limpio.vendido).toBe(0);
  expect(JSON.stringify(limpio) + promptConsejos(limpio)).not.toMatch(/Ana|<b>/);
  expect(limpiarDatos(null)).toBeNull();
});
