/**
 * Imagen de anuncio para el estado de WhatsApp / redes, dibujada en un <canvas>
 * en el navegador (sin servicios externos). Usa el color del tendero.
 */
import { formatCOP } from './marketing-helpers';

export type AdFormat = 'estado' | 'post';

export const AD_SIZES: Record<AdFormat, { width: number; height: number }> = {
  estado: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1080 },
};

export interface AdImageProduct {
  name: string;
  price: number;
  oldPrice?: number;
  unitLabel?: string;
  imageUrl?: string | null;
}

export interface AdImageOptions {
  format: AdFormat;
  products: AdImageProduct[]; // 1 a 4
  storeName: string;
  /** Color del tendero (botones) y su tinte suave (fondo). */
  brand: string;
  brandLight: string;
  /** Línea de contacto al pie ("Pide en posib.dev/store/rosa" o el WhatsApp). */
  footer?: string | null;
  fontFamily?: string;
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

/** Carga una foto con CORS; si falla (o ensuciaría el canvas) devuelve null. */
export function loadAdImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  let pending = imageCache.get(url);
  if (!pending) {
    pending = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imageCache.set(url, pending);
  }
  return pending;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Parte el texto en líneas que quepan en `maxWidth`; corta con "…" si sobran. */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth || !line) {
      line = test;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last.trimEnd()}…`;
    return kept;
  }
  return lines;
}

/** Ajusta el tamaño de letra hasta que el texto quepa en una línea. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, start: number, min: number, weight: string, family: string): number {
  let size = start;
  ctx.font = `${weight} ${size}px ${family}`;
  while (size > min && ctx.measureText(text).width > maxWidth) {
    size -= 4;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  return size;
}

/** Dibuja la foto dentro del recuadro (contain), o la inicial si no hay foto. */
function drawPhoto(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  name: string,
  x: number, y: number, w: number, h: number,
  brandLight: string, brand: string, family: string,
) {
  ctx.save();
  roundRect(ctx, x, y, w, h, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.clip();
  if (img && img.naturalWidth > 0) {
    const pad = Math.min(w, h) * 0.06;
    const scale = Math.min((w - pad * 2) / img.naturalWidth, (h - pad * 2) / img.naturalHeight);
    const iw = img.naturalWidth * scale;
    const ih = img.naturalHeight * scale;
    ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  } else {
    ctx.fillStyle = brandLight;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = brand;
    ctx.font = `800 ${Math.round(Math.min(w, h) * 0.4)}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((name.trim()[0] ?? '?').toUpperCase(), x + w / 2, y + h / 2);
  }
  ctx.restore();
}

function drawDiscountBadge(ctx: CanvasRenderingContext2D, p: AdImageProduct, cx: number, cy: number, r: number, brand: string, family: string) {
  if (!p.oldPrice || p.oldPrice <= p.price) return;
  const pct = Math.round((1 - p.price / p.oldPrice) * 100);
  if (pct <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = brand;
  ctx.fill();
  ctx.lineWidth = r * 0.08;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(r * 0.62)}px ${family}`;
  ctx.fillText(`-${pct}%`, cx, cy);
  ctx.restore();
}

/** Precio (y precio tachado si hay oferta), centrado en `cx`. Devuelve el alto usado. */
function drawPrice(
  ctx: CanvasRenderingContext2D, p: AdImageProduct, cx: number, y: number,
  size: number, brand: string, family: string,
): number {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let used = 0;
  if (p.oldPrice && p.oldPrice > p.price) {
    const oldSize = Math.round(size * 0.42);
    ctx.font = `600 ${oldSize}px ${family}`;
    ctx.fillStyle = '#6b7280';
    const oldText = `Antes ${formatCOP(p.oldPrice)}`;
    ctx.fillText(oldText, cx, y);
    const w = ctx.measureText(oldText).width;
    const strikeY = y + oldSize * 0.55;
    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = Math.max(2, oldSize * 0.08);
    ctx.beginPath();
    // Solo se tacha el precio, no la palabra "Antes"
    ctx.moveTo(cx - w / 2 + ctx.measureText('Antes ').width, strikeY);
    ctx.lineTo(cx + w / 2, strikeY);
    ctx.stroke();
    used += oldSize * 1.25;
  }
  ctx.font = `800 ${size}px ${family}`;
  ctx.fillStyle = brand;
  const unit = p.unitLabel ? ` /${p.unitLabel}` : '';
  ctx.fillText(`${formatCOP(p.price)}${unit}`, cx, y + used);
  return used + size;
}

export async function renderAdImage(canvas: HTMLCanvasElement, opts: AdImageOptions): Promise<void> {
  const { width: W, height: H } = AD_SIZES[opts.format];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const family = opts.fontFamily || 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const products = opts.products.slice(0, 4);
  const images = await Promise.all(products.map((p) => loadAdImage(p.imageUrl)));
  const tall = opts.format === 'estado';
  const hasOffer = products.some((p) => p.oldPrice && p.oldPrice > p.price);

  // Fondo
  ctx.fillStyle = opts.brandLight;
  ctx.fillRect(0, 0, W, H);

  // Encabezado: nombre de la tienda sobre el color del tendero
  const headerH = tall ? 300 : 190;
  ctx.fillStyle = opts.brand;
  ctx.fillRect(0, 0, W, headerH);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const storeSize = fitFont(ctx, opts.storeName, W - 120, tall ? 84 : 68, 36, '800', family);
  ctx.fillText(opts.storeName, W / 2, headerH / 2 - storeSize * 0.32);
  ctx.font = `600 ${Math.round(storeSize * 0.45)}px ${family}`;
  ctx.globalAlpha = 0.9;
  ctx.fillText(hasOffer ? '¡OFERTA!' : products.length > 1 ? 'Lo que tenemos para ti' : '¡Ya lo tenemos!', W / 2, headerH / 2 + storeSize * 0.55);
  ctx.globalAlpha = 1;

  // Pie
  const footerH = opts.footer ? (tall ? 200 : 130) : 40;
  if (opts.footer) {
    ctx.fillStyle = '#1f2937';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitFont(ctx, opts.footer, W - 120, tall ? 46 : 38, 24, '700', family);
    ctx.fillText(opts.footer, W / 2, H - footerH / 2);
  }

  const top = headerH + (tall ? 70 : 40);
  const bottom = H - footerH - (tall ? 40 : 20);
  const areaH = bottom - top;
  const margin = 60;

  if (products.length === 1) {
    const p = products[0];
    const priceH = (p.oldPrice && p.oldPrice > p.price ? 1.42 : 1) * (tall ? 150 : 104);
    const nameSize = tall ? 72 : 54;
    ctx.font = `700 ${nameSize}px ${family}`;
    const nameLines = wrapLines(ctx, p.name, W - margin * 2, 2);
    const textH = nameLines.length * nameSize * 1.2 + 30 + priceH;
    const photoSize = Math.min(W - margin * 2, areaH - textH - 40);
    const photoX = (W - photoSize) / 2;
    drawPhoto(ctx, images[0], p.name, photoX, top, photoSize, photoSize, opts.brandLight, opts.brand, family);
    drawDiscountBadge(ctx, p, photoX + photoSize - 40, top + 40, tall ? 120 : 92, opts.brand, family);

    let y = top + photoSize + 40;
    ctx.fillStyle = '#111827';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${nameSize}px ${family}`;
    for (const line of nameLines) {
      ctx.fillText(line, W / 2, y);
      y += nameSize * 1.2;
    }
    drawPrice(ctx, p, W / 2, y + 30, tall ? 150 : 104, opts.brand, family);
    return;
  }

  // Varios productos: rejilla de tarjetas (1 columna x n en estado si son 2; si no, 2x2)
  const cols = tall && products.length === 2 ? 1 : 2;
  const rows = Math.ceil(products.length / cols);
  const gap = 36;
  const cardW = (W - margin * 2 - gap * (cols - 1)) / cols;
  const cardH = (areaH - gap * (rows - 1)) / rows;

  products.forEach((p, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    // Si la última fila tiene un solo producto, centrarlo
    const inLastRow = row === rows - 1 && products.length % cols === 1 && cols === 2;
    const x = inLastRow ? (W - cardW) / 2 : margin + col * (cardW + gap);
    const y = top + row * (cardH + gap);

    ctx.save();
    roundRect(ctx, x, y, cardW, cardH, 36);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    const priceSize = Math.round(Math.min(cardW * 0.14, cardH * 0.11));
    const nameSize = Math.round(priceSize * 0.5);
    const priceH = (p.oldPrice && p.oldPrice > p.price ? 1.42 : 1) * priceSize;
    const textH = nameSize * 1.2 * 2 + 16 + priceH + 30;
    const pad = 24;
    const photoH = cardH - textH - pad;
    drawPhoto(ctx, images[i], p.name, x + pad, y + pad, cardW - pad * 2, photoH - pad, opts.brandLight, opts.brand, family);
    drawDiscountBadge(ctx, p, x + cardW - pad - 20, y + pad + 20, priceSize * 0.75, opts.brand, family);

    let ty = y + photoH + 6;
    ctx.fillStyle = '#111827';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${nameSize}px ${family}`;
    for (const line of wrapLines(ctx, p.name, cardW - pad * 2, 2)) {
      ctx.fillText(line, x + cardW / 2, ty);
      ty += nameSize * 1.2;
    }
    drawPrice(ctx, p, x + cardW / 2, ty + 10, priceSize, opts.brand, family);
  });
}

/** El canvas como archivo PNG (para compartir o descargar). */
export function canvasToFile(canvas: HTMLCanvasElement, fileName: string): Promise<File | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob ? new File([blob], fileName, { type: 'image/png' }) : null), 'image/png');
    } catch {
      // Canvas "sucio" por una foto sin CORS
      resolve(null);
    }
  });
}
