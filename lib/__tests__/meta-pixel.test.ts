/**
 * @jest-environment jsdom
 */
import {
  META_PIXEL_ID,
  esRutaPublicaMedible,
  loadMetaPixel,
  trackMetaSignup,
} from '../meta-pixel';

type W = Window & { fbq?: unknown; _fbq?: unknown; __posibPixelInit?: boolean };

function limpiar() {
  const w = window as W;
  delete w.fbq;
  delete w._fbq;
  delete w.__posibPixelInit;
  document.head.innerHTML = '';
  localStorage.clear();
}

beforeEach(limpiar);

describe('esRutaPublicaMedible', () => {
  it('mide el inicio y las páginas públicas', () => {
    expect(esRutaPublicaMedible('/')).toBe(true);
    expect(esRutaPublicaMedible('/sign-up')).toBe(true);
    expect(esRutaPublicaMedible('/funcionalidades')).toBe(true);
  });

  it('NO mide el panel ni las tiendas de los clientes', () => {
    expect(esRutaPublicaMedible('/dashboard')).toBe(false);
    expect(esRutaPublicaMedible('/dashboard/pos')).toBe(false);
    expect(esRutaPublicaMedible('/store/la-esquina')).toBe(false);
    expect(esRutaPublicaMedible('/tienda/la-esquina/cart')).toBe(false);
    expect(esRutaPublicaMedible('/api/x')).toBe(false);
  });

  it('no confunde rutas que solo empiezan parecido', () => {
    expect(esRutaPublicaMedible('/storefront-info')).toBe(true);
    expect(esRutaPublicaMedible(null)).toBe(false);
  });
});

describe('loadMetaPixel', () => {
  it('carga fbevents.js una sola vez aunque se llame varias veces', () => {
    loadMetaPixel();
    loadMetaPixel();
    const scripts = document.head.querySelectorAll('script[src*="fbevents.js"]');
    expect(scripts).toHaveLength(1);
  });

  it('encola el init con el ID del píxel de posib.dev', () => {
    const fbq = loadMetaPixel() as unknown as { queue: unknown[][] };
    expect(META_PIXEL_ID).toBe('2978236995890135');
    expect(fbq.queue[0]).toEqual(['init', META_PIXEL_ID]);
    expect(fbq.queue).toHaveLength(1);
  });
});

describe('trackMetaSignup', () => {
  const eventos = () =>
    (window as unknown as { fbq: { queue: unknown[][] } }).fbq.queue.filter(
      (q) => q[0] === 'track' && q[1] === 'CompleteRegistration',
    );

  it('registra el evento de registro', () => {
    trackMetaSignup('user_1');
    expect(eventos()).toHaveLength(1);
    expect(eventos()[0][2]).toEqual({ value: 1.0, currency: 'COP' });
  });

  it('no cuenta dos veces al mismo usuario (sign-up + respaldo global)', () => {
    trackMetaSignup('user_1');
    trackMetaSignup('user_1');
    expect(eventos()).toHaveLength(1);
  });

  it('cuenta por separado a usuarios distintos', () => {
    trackMetaSignup('user_1');
    trackMetaSignup('user_2');
    expect(eventos()).toHaveLength(2);
  });
});
