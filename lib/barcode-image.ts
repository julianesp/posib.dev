import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';

/**
 * Leer códigos de barras desde una foto (además del escaneo con cámara).
 *
 * Usa los mismos formatos y el mismo orden que el escáner en vivo
 * (components/products/barcode-scanner-zxing.tsx): primero el detector nativo
 * del navegador si existe (Chrome en Android) y si no ZXing. Así una foto y el
 * escaneo dan el mismo código.
 */

/** Formatos de productos para ZXing (EAN/UPC/Code 128...). Sin QR ni PDF417. */
export const PRODUCT_BARCODE_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
];

/** Los mismos formatos con el nombre que usa el BarcodeDetector nativo. */
export const NATIVE_PRODUCT_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'itf',
  'codabar',
];

export function productBarcodeHints(): Map<DecodeHintType, unknown> {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, PRODUCT_BARCODE_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return hints;
}

export interface RgbaImage {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/** Pasa RGBA a gris (luminancia), como lo hace ZXing. */
export function toLuminance(img: RgbaImage): Uint8ClampedArray {
  const { data, width, height } = img;
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    const a = data[p + 3];
    // Transparente cuenta como blanco (PNG recortados).
    if (a === 0) {
      out[i] = 255;
      continue;
    }
    out[i] = (data[p] * 306 + data[p + 1] * 601 + data[p + 2] * 117 + 0x200) >> 10;
  }
  return out;
}

/** Gira la imagen en gris 90° a la derecha (código fotografiado de lado). */
export function rotateLuminance90(lum: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height);
  // Nueva imagen: ancho = height, alto = width.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      out[x * height + (height - 1 - y)] = lum[y * width + x];
    }
  }
  return out;
}

function decodeLum(reader: MultiFormatReader, lum: Uint8ClampedArray, width: number, height: number): string | null {
  try {
    const source = new RGBLuminanceSource(lum, width, height);
    const result = reader.decodeWithState(new BinaryBitmap(new HybridBinarizer(source)));
    const text = result.getText().trim();
    return text || null;
  } catch {
    // NotFound / Checksum / Format: no hay código legible en esta orientación.
    return null;
  } finally {
    reader.reset();
  }
}

/**
 * Busca un código de barras de producto en una imagen RGBA con ZXing.
 * Prueba derecho y girado 90° (fotos tomadas con el celular de lado).
 */
export function decodeBarcodeFromRgba(img: RgbaImage): string | null {
  const reader = new MultiFormatReader();
  reader.setHints(productBarcodeHints());
  const lum = toLuminance(img);
  return (
    decodeLum(reader, lum, img.width, img.height) ??
    decodeLum(reader, rotateLuminance90(lum, img.width, img.height), img.height, img.width)
  );
}

/**
 * Tamaños (lado mayor, en px) en que se intenta leer una foto. Primero uno
 * moderado (rápido y suficiente casi siempre); si falla, más grande para
 * códigos pequeños en fotos tomadas de lejos. Nunca más grande que la foto.
 */
export function decodeSizes(width: number, height: number): number[] {
  const longest = Math.max(width, height);
  const sizes = [1280, 2400].map((s) => Math.min(s, longest));
  return sizes.filter((s, i) => s > 0 && sizes.indexOf(s) === i);
}

/** Quita espacios y repetidos, conservando el orden. */
export function uniqueCodes(codes: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of codes) {
    const code = (raw ?? '').trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

type NativeDetector = { detect: (src: ImageBitmapSource) => Promise<{ rawValue: string }[]> };

async function loadImage(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      // Respeta la orientación EXIF de las fotos del celular.
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Algunos navegadores no abren ciertos formatos con createImageBitmap: probar con <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export class ImageOpenError extends Error {
  constructor() {
    super('No se pudo abrir la imagen');
    this.name = 'ImageOpenError';
  }
}

/**
 * Lee los códigos de barras de una foto subida.
 * Devuelve los códigos encontrados (puede ser más de uno con el detector
 * nativo) o una lista vacía. Lanza ImageOpenError si la foto no se puede abrir.
 */
export async function readBarcodesFromImageFile(file: Blob): Promise<string[]> {
  let image: Awaited<ReturnType<typeof loadImage>>;
  try {
    image = await loadImage(file);
  } catch {
    throw new ImageOpenError();
  }
  if (!image.width || !image.height) {
    image.close();
    throw new ImageOpenError();
  }

  try {
    // 1) Detector nativo (el mismo que usa el escáner en vivo cuando existe).
    const NativeCtor = (globalThis as unknown as {
      BarcodeDetector?: new (o: { formats: string[] }) => NativeDetector;
    }).BarcodeDetector;
    if (NativeCtor) {
      try {
        const detector = new NativeCtor({ formats: NATIVE_PRODUCT_FORMATS });
        const found = uniqueCodes((await detector.detect(image.source as ImageBitmapSource)).map((f) => f.rawValue));
        if (found.length > 0) return found;
      } catch {
        // formatos no soportados o error del detector: queda ZXing
      }
    }

    // 2) ZXing sobre la foto reducida (y luego más grande si no aparece).
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];
    for (const size of decodeSizes(image.width, image.height)) {
      const scale = size / Math.max(image.width, image.height);
      const w = Math.max(1, Math.round(image.width * scale));
      const h = Math.max(1, Math.round(image.height * scale));
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(image.source, 0, 0, w, h);
      const code = decodeBarcodeFromRgba(ctx.getImageData(0, 0, w, h));
      if (code) return [code];
      // Ceder un momento para que la pantalla no se congele entre intentos.
      await new Promise((r) => setTimeout(r, 0));
    }
    return [];
  } finally {
    image.close();
  }
}
