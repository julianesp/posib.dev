import { posProductImageUrl, posProductImageUrls } from '../product-image';

const ORIG = 'https://res.cloudinary.com/tiendapos/image/upload/v1769917473/products/ykc38titjk4d2jdypvjb.jpg';

describe('posProductImageUrl', () => {
  it('pide a Cloudinary la versión de 400 px', () => {
    expect(posProductImageUrl(ORIG)).toBe(
      'https://res.cloudinary.com/tiendapos/image/upload/w_400,c_limit,q_auto/v1769917473/products/ykc38titjk4d2jdypvjb.jpg'
    );
  });

  it('no toca fotos que ya traen transformación', () => {
    const t = 'https://res.cloudinary.com/tiendapos/image/upload/w_200,c_fill/v1/products/a.jpg';
    expect(posProductImageUrl(t)).toBe(t);
  });

  it('deja igual las direcciones que no son de Cloudinary y las vacías', () => {
    expect(posProductImageUrl('https://example.com/a.jpg')).toBe('https://example.com/a.jpg');
    expect(posProductImageUrl(undefined)).toBe('');
    expect(posProductImageUrl('')).toBe('');
  });

  it('funciona sin versión en la dirección', () => {
    expect(posProductImageUrl('https://res.cloudinary.com/x/image/upload/products/a.png')).toBe(
      'https://res.cloudinary.com/x/image/upload/w_400,c_limit,q_auto/products/a.png'
    );
  });
});

describe('posProductImageUrls', () => {
  it('toma la primera foto de cada producto, sin repetir y sin vacíos', () => {
    expect(
      posProductImageUrls([
        { images: [ORIG, 'https://res.cloudinary.com/tiendapos/image/upload/v2/otra.jpg'] },
        { images: [ORIG] },
        { images: [] },
        { images: null },
        {},
      ])
    ).toEqual([posProductImageUrl(ORIG)]);
  });
});
