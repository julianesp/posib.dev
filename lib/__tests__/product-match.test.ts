import {
  buildProductIndex,
  findProductMatch,
  productMatchKey,
  productSignature,
  signatureSimilarity,
} from '../product-match';
import { findDuplicateGroups } from '../duplicate-helpers';
import type { ProductWithRelations } from '../types';

const products = [
  { id: 'a', name: '3D 1KILO', barcode: '7702191521830' },
  { id: 'b', name: '3D 125 GR' },
  { id: 'c', name: '3D 250 GR N' },
  { id: 'd', name: '3D 500 GR' },
  { id: 'e', name: '3D LIQ 240 ML' },
  { id: 'f', name: 'Salsa de tomate 500 gr' },
  { id: 'g', name: 'Leche Alquería 1 L' },
  { id: 'h', name: 'Arroz Diana 1.000 GR' },
];
const index = buildProductIndex(products);
const match = (name: string, barcode?: string, aliases?: Record<string, string>) =>
  findProductMatch(index, { name, barcode }, aliases);

describe('productMatchKey', () => {
  it('trata igual 1K, 1 KILO, 1 KG y 1000 GR', () => {
    const key = productMatchKey('3D 1KILO');
    expect(productMatchKey('3D 1K')).toBe(key);
    expect(productMatchKey('3d 1 kg')).toBe(key);
    expect(productMatchKey('3D 1000GR')).toBe(key);
    expect(productMatchKey('3D 1.000 gr')).toBe(key);
  });

  it('convierte litros a mililitros y respeta decimales', () => {
    expect(productMatchKey('Leche 1 L')).toBe(productMatchKey('LECHE 1000 ML'));
    expect(productMatchKey('Gaseosa 1,5 lt')).toBe(productMatchKey('gaseosa 1500ml'));
  });

  it('ignora tildes, mayúsculas, signos y el orden de las palabras', () => {
    expect(productMatchKey('Leche Alquería 1L')).toBe(productMatchKey('alqueria - LECHE 1 l'));
  });

  it('distingue presentaciones distintas', () => {
    expect(productMatchKey('3D 125 GR')).not.toBe(productMatchKey('3D 1K'));
  });
});

describe('signatureSimilarity', () => {
  it('da 0 si la presentación es distinta', () => {
    expect(signatureSimilarity(productSignature('3D 125 GR'), productSignature('3D 1KILO'))).toBe(0);
  });

  it('reconoce palabras abreviadas', () => {
    const s = signatureSimilarity(productSignature('3D liquido 240ml'), productSignature('3D LIQ 240 ML'));
    expect(s).toBeGreaterThanOrEqual(0.6);
    expect(s).toBeLessThan(1);
  });

  it('no confunde palabras que solo empiezan igual con otras distintas', () => {
    expect(signatureSimilarity(productSignature('Sal 500 gr'), productSignature('Salsa de tomate 500 gr'))).toBeLessThan(0.6);
  });
});

describe('findProductMatch', () => {
  it('suma "3D 1K" de la factura a "3D 1KILO" sin preguntar', () => {
    const r = match('3D 1K');
    expect(r.sure?.id).toBe('a');
    expect(r.reason).toBe('name');
  });

  it('el código de barras manda', () => {
    expect(match('Otro nombre', '7702191521830').sure?.id).toBe('a');
  });

  it('no une con un producto que tiene otro código de barras', () => {
    expect(match('3D 1K', '7700000000017').sure).toBeUndefined();
  });

  it('un código corto (referencia del proveedor) no descarta el producto', () => {
    expect(match('3D 1K', 'REF-22').sure?.id).toBe('a');
  });

  it('pregunta cuando solo se parece', () => {
    const r = match('3D 250 GR');
    expect(r.sure).toBeUndefined();
    expect(r.candidates[0].product.id).toBe('c');
  });

  it('no ofrece nada si no se parece a ninguno', () => {
    const r = match('Coca Cola 1.5 L');
    expect(r.sure).toBeUndefined();
    expect(r.candidates).toHaveLength(0);
  });

  it('usa el nombre que el tendero ya unió antes', () => {
    const aliases = { [productMatchKey('DETERG 3D X KILO')]: 'a' };
    const r = match('Deterg 3D x kilo', undefined, aliases);
    expect(r.sure?.id).toBe('a');
    expect(r.reason).toBe('alias');
  });

  it('si hay dos productos con el mismo nombre, pregunta', () => {
    const twins = buildProductIndex([
      { id: '1', name: 'Jabón Rey 300 gr' },
      { id: '2', name: 'JABON REY 300GR' },
    ]);
    const r = findProductMatch(twins, { name: 'jabon rey 300 g' });
    expect(r.sure).toBeUndefined();
    expect(r.candidates.map((c) => c.product.id).sort()).toEqual(['1', '2']);
  });
});

describe('findDuplicateGroups con presentaciones escritas distinto', () => {
  it('agrupa "3D 1K" con "3D 1KILO" para poder unirlos', () => {
    const list = [
      { id: 'a', name: '3D 1KILO', barcode: '7702191521830', stock: 2 },
      { id: 'x', name: '3D 1K', stock: 20 },
      { id: 'b', name: '3D 125 GR', stock: 0 },
    ] as unknown as ProductWithRelations[];
    const groups = findDuplicateGroups(list);
    expect(groups).toHaveLength(1);
    expect(groups[0].products.map((p) => p.id).sort()).toEqual(['a', 'x']);
  });
});
