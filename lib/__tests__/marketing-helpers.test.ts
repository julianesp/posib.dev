import {
  buildAdMessages,
  buildComebackMessage,
  DEFAULT_COMEBACK_TEMPLATE,
  findLapsedCustomers,
  firstName,
  offerPrice,
  type MarketingSale,
} from '../marketing-helpers';

const NOW = new Date('2026-12-10T15:00:00Z'); // 10 a. m. en Colombia

/** Venta a las 10 a. m. de Colombia, hace `daysAgo` días. */
function sale(customerId: string | null, daysAgo: number, total = 10000, extra: Partial<MarketingSale> = {}): MarketingSale {
  return {
    customer_id: customerId,
    total,
    status: 'completada',
    created_at: new Date(NOW.getTime() - daysAgo * 86400000).toISOString(),
    ...extra,
  };
}

const customers = [
  { id: 'a', name: 'ANA PÉREZ', phone: '3001112233' },
  { id: 'b', name: 'Beto', phone: '3002223344' },
  { id: 'c', name: 'Carla', phone: null },
];

describe('findLapsedCustomers', () => {
  it('detecta al cliente semanal que lleva 3 semanas sin venir', () => {
    const sales = [sale('a', 21), sale('a', 28), sale('a', 35), sale('a', 42)];
    const [lapsed] = findLapsedCustomers(customers, sales, NOW);
    expect(lapsed.customer.id).toBe('a');
    expect(lapsed.visits).toBe(4);
    expect(lapsed.avgGapDays).toBe(7);
    expect(lapsed.daysSince).toBe(21);
    expect(lapsed.totalSpent).toBe(40000);
  });

  it('no avisa antes del doble de su frecuencia habitual', () => {
    // Viene cada 10 días; lleva 15: aún no (umbral 20).
    const sales = [sale('a', 15), sale('a', 25), sale('a', 35)];
    expect(findLapsedCustomers(customers, sales, NOW)).toHaveLength(0);
  });

  it('nunca avisa antes de minDays aunque venga a diario', () => {
    const sales = [sale('a', 5), sale('a', 6), sale('a', 7)];
    expect(findLapsedCustomers(customers, sales, NOW)).toHaveLength(0);
    expect(findLapsedCustomers(customers, sales, NOW, { minDays: 4 })).toHaveLength(1);
  });

  it('ignora clientes de una sola visita, ventas canceladas y ventas sin cliente', () => {
    const sales = [
      sale('b', 30),
      sale('b', 30, 5000), // mismo día: cuenta como una visita
      sale('c', 40, 1000, { status: 'cancelada' }),
      sale('c', 50),
      sale(null, 60),
    ];
    expect(findLapsedCustomers(customers, sales, NOW)).toHaveLength(0);
  });

  it('descarta a los que llevan demasiado tiempo (perdidos)', () => {
    const sales = [sale('a', 200), sale('a', 207)];
    expect(findLapsedCustomers(customers, sales, NOW)).toHaveLength(0);
  });

  it('ordena por lo gastado y calcula el producto favorito', () => {
    const items = (ids: string[]) => ids.map((product_id) => ({ product_id, quantity: 1 }));
    const sales = [
      sale('a', 30, 5000, { items: items(['pan']) }),
      sale('a', 37, 5000, { items: items(['pan', 'leche']) }),
      sale('b', 30, 50000, { items: items(['arroz']) }),
      sale('b', 37, 50000, { items: items(['arroz']) }),
    ];
    const result = findLapsedCustomers(customers, sales, NOW);
    expect(result.map((r) => r.customer.id)).toEqual(['b', 'a']);
    expect(result[1].favoriteProductId).toBe('pan');
  });

  it('agrupa por día de Colombia, no de UTC', () => {
    // 11 p. m. y 11:30 p. m. del mismo día en Colombia (UTC del día siguiente la segunda).
    const sales = [
      { customer_id: 'a', total: 1, status: 'completada', created_at: '2026-11-01T04:00:00Z' },
      { customer_id: 'a', total: 1, status: 'completada', created_at: '2026-11-01T04:30:00Z' },
    ];
    expect(findLapsedCustomers(customers, sales, NOW, { minVisits: 2 })).toHaveLength(0);
  });
});

describe('firstName', () => {
  it('toma el primer nombre con mayúscula inicial', () => {
    expect(firstName('  MARÍA JOSÉ PÉREZ ')).toBe('María');
    expect(firstName('')).toBe('');
  });
});

describe('buildComebackMessage', () => {
  it('reemplaza nombre, tienda y producto', () => {
    const text = buildComebackMessage(DEFAULT_COMEBACK_TEMPLATE, {
      customerName: 'ANA PÉREZ',
      storeName: 'Tienda Doña Rosa',
      favoriteProduct: 'pan aliñado',
    });
    expect(text).toBe(
      'Hola Ana 👋 Te extrañamos en Tienda Doña Rosa. Ya tenemos pan aliñado como te gusta. ¡Te esperamos! 😊',
    );
  });

  it('quita la frase opcional si no hay producto favorito', () => {
    const text = buildComebackMessage(DEFAULT_COMEBACK_TEMPLATE, { customerName: 'Beto', storeName: null });
    expect(text).toBe('Hola Beto 👋 Te extrañamos en la tienda. ¡Te esperamos! 😊');
  });
});

describe('offerPrice', () => {
  it('aplica porcentaje y redondea a $50 hacia arriba', () => {
    expect(offerPrice(3300, { discount_percentage: 10 })).toBe(3000);
    expect(offerPrice(2990, { discount_percentage: 20 })).toBe(2400);
  });
  it('aplica monto fijo y no baja de 0', () => {
    expect(offerPrice(5000, { discount_amount: 1000 })).toBe(4000);
    expect(offerPrice(500, { discount_amount: 1000 })).toBe(0);
  });
});

describe('buildAdMessages', () => {
  it('arma mensajes de oferta con precio anterior y enlace', () => {
    const [first] = buildAdMessages({
      products: [{ name: 'Leche Alquería', price: 4000, oldPrice: 4500 }],
      storeName: 'Doña Rosa',
      link: 'https://posib.dev/store/rosa',
    });
    expect(first).toContain('Leche Alquería a $4.000 (antes $4.500)');
    expect(first).toContain('https://posib.dev/store/rosa');
  });

  it('lista varios productos y sin enlace invita a la tienda', () => {
    const messages = buildAdMessages({
      products: [
        { name: 'Tomate', price: 3000, unitLabel: 'kg' },
        { name: 'Papa', price: 2500, unitLabel: 'kg' },
      ],
      storeName: 'Fruver',
    });
    expect(messages).toHaveLength(3);
    expect(messages[0]).toContain('• Tomate: $3.000 el kg');
    expect(messages[0]).toContain('pasa por la tienda');
  });
});
