import { getStoreQrUrl, QR_REDIRECT_BASE } from '../qr-redirect';

describe('getStoreQrUrl', () => {
  it('apunta a la redirección propia (no a .dev) con el slug', () => {
    const url = getStoreQrUrl('tienda-saira');
    expect(url).toBe('https://julianesp.github.io/posib/?t=tienda-saira');
    expect(new URL(url).hostname.endsWith('.dev')).toBe(false);
  });

  it('codifica caracteres raros del slug', () => {
    expect(getStoreQrUrl('a b&c')).toBe(`${QR_REDIRECT_BASE}?t=a%20b%26c`);
  });
});
