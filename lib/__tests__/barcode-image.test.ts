import {
  decodeBarcodeFromRgba,
  decodeSizes,
  rotateLuminance90,
  toLuminance,
  uniqueCodes,
  type RgbaImage,
} from '../barcode-image';

// --- Generador mínimo de EAN-13 para las pruebas (sin dependencias) ---
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = L.map((p) => p.replace(/[01]/g, (b) => (b === '0' ? '1' : '0')));
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

function ean13CheckDigit(first12: string): number {
  const sum = first12
    .split('')
    .map(Number)
    .reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10;
}

function ean13Modules(code: string): string {
  const d = code.split('').map(Number);
  const parity = PARITY[d[0]];
  let bits = '101';
  for (let i = 1; i <= 6; i++) bits += parity[i - 1] === 'L' ? L[d[i]] : G[d[i]];
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += R[d[i]];
  bits += '101';
  return bits;
}

/** Imagen RGBA blanca con el código dibujado en negro. */
function ean13Image(code: string, moduleWidth = 3, barHeight = 80, quiet = 12): RgbaImage {
  const bits = ean13Modules(code);
  const width = (bits.length + quiet * 2) * moduleWidth;
  const height = barHeight + 40;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 20; y < 20 + barHeight; y++) {
    for (let m = 0; m < bits.length; m++) {
      if (bits[m] !== '1') continue;
      for (let k = 0; k < moduleWidth; k++) {
        const x = (quiet + m) * moduleWidth + k;
        const p = (y * width + x) * 4;
        data[p] = data[p + 1] = data[p + 2] = 0;
      }
    }
  }
  return { data, width, height };
}

function rotateRgba90(img: RgbaImage): RgbaImage {
  const { data, width, height } = img;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = (x * height + (height - 1 - y)) * 4;
      out.set(data.subarray(src, src + 4), dst);
    }
  }
  return { data: out, width: height, height: width };
}

const CODE = (() => {
  const first12 = '770200400350';
  return first12 + ean13CheckDigit(first12);
})();

describe('decodeBarcodeFromRgba (foto subida en Agregar productos rápido)', () => {
  it('lee un EAN-13 de una imagen', () => {
    expect(decodeBarcodeFromRgba(ean13Image(CODE))).toBe(CODE);
  });

  it('lee el código aunque la foto esté de lado (girada 90°)', () => {
    expect(decodeBarcodeFromRgba(rotateRgba90(ean13Image(CODE)))).toBe(CODE);
  });

  it('lee otro código distinto (no devuelve uno fijo)', () => {
    const first12 = '750123456789';
    const other = first12 + ean13CheckDigit(first12);
    expect(decodeBarcodeFromRgba(ean13Image(other, 2))).toBe(other);
  });

  it('devuelve null si la imagen no tiene código', () => {
    const blank: RgbaImage = { data: new Uint8ClampedArray(200 * 100 * 4).fill(255), width: 200, height: 100 };
    expect(decodeBarcodeFromRgba(blank)).toBeNull();
  });
});

describe('toLuminance', () => {
  it('pasa blanco, negro y transparente a gris', () => {
    const data = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 0]);
    expect(Array.from(toLuminance({ data, width: 3, height: 1 }))).toEqual([255, 0, 255]);
  });
});

describe('rotateLuminance90', () => {
  it('gira a la derecha', () => {
    // 2x3 (ancho 2, alto 3):
    // 1 2
    // 3 4
    // 5 6
    const lum = new Uint8ClampedArray([1, 2, 3, 4, 5, 6]);
    // girada 90° a la derecha → ancho 3, alto 2:
    // 5 3 1
    // 6 4 2
    expect(Array.from(rotateLuminance90(lum, 2, 3))).toEqual([5, 3, 1, 6, 4, 2]);
  });
});

describe('decodeSizes', () => {
  it('prueba primero reducida y luego más grande', () => {
    expect(decodeSizes(4000, 3000)).toEqual([1280, 2400]);
  });

  it('no agranda fotos pequeñas ni repite tamaños', () => {
    expect(decodeSizes(800, 600)).toEqual([800]);
    expect(decodeSizes(1600, 1200)).toEqual([1280, 1600]);
  });
});

describe('uniqueCodes', () => {
  it('quita vacíos, espacios y repetidos', () => {
    expect(uniqueCodes([' 123 ', '123', '', null, undefined, '456'])).toEqual(['123', '456']);
  });
});
