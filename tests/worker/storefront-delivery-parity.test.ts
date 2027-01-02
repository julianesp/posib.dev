/**
 * El checkout (lib/storefront-delivery.ts) y el Worker deben ofrecer las mismas
 * formas de entrega: si no, el cliente elige una opción que el servidor rechaza.
 */
import {
  allowedDeliveryMethods as front,
  cleanDeliveryAddress as frontAddress,
  shippingContactProblem as frontProblem,
} from '../../lib/storefront-delivery';
import {
  allowedDeliveryMethods as worker,
  cleanDeliveryAddress as workerAddress,
  shippingContactProblem as workerProblem,
} from '../../cloudflare-migration/src/routes/storefront';

describe('formas de entrega de la tienda', () => {
  it.each([
    [{ store_shipping_enabled: 1, store_pickup_enabled: 1 }, { shipping: true, pickup: true }],
    [{ store_shipping_enabled: 0, store_pickup_enabled: 1 }, { shipping: false, pickup: true }],
    [{ store_shipping_enabled: 1, store_pickup_enabled: 0 }, { shipping: true, pickup: false }],
    // Las dos apagadas: se deja recoger para que la tienda no quede sin pedidos.
    [{ store_shipping_enabled: 0, store_pickup_enabled: 0 }, { shipping: false, pickup: true }],
    // Tiendas viejas sin configurar: domicilio nace apagado, recogida encendida.
    [{ store_shipping_enabled: null, store_pickup_enabled: null }, { shipping: false, pickup: true }],
    [{}, { shipping: false, pickup: true }],
  ])('%j → %j (igual en el checkout y en el Worker)', (config, expected) => {
    expect(front(config)).toEqual(expected);
    expect(worker(config)).toEqual(expected);
  });
});

describe('envío por mototaxista: dirección y teléfono', () => {
  it.each([
    [{ address: 'Cra 5 # 10-20', phone: '310 987 6543' }, null],
    [{ address: 'Barrio Centro', phone: '4201234' }, null],
    [{ address: '', phone: '3109876543' }, 'dirección'],
    [{ address: '  \n ', phone: '3109876543' }, 'dirección'],
    [{ address: 'Cra 5', phone: '' }, 'teléfono'],
    [{ address: 'Cra 5', phone: '12345' }, 'teléfono'],
    [{ address: 'Cra 5', phone: 'no tengo' }, 'teléfono'],
  ])('%j (igual en el checkout y en el Worker)', (data, expected) => {
    for (const problem of [frontProblem(data), workerProblem(data)]) {
      if (expected === null) expect(problem).toBeNull();
      else expect(problem).toContain(expected);
    }
  });

  it('deja la dirección en una sola línea y con tope de largo', () => {
    const address = '  Calle 3 #4-5\n  casa azul  ';
    expect(frontAddress(address)).toBe('Calle 3 #4-5 casa azul');
    expect(workerAddress(address)).toBe('Calle 3 #4-5 casa azul');
    expect(frontAddress('x'.repeat(500))).toHaveLength(300);
    expect(workerAddress('x'.repeat(500))).toHaveLength(300);
  });
});
