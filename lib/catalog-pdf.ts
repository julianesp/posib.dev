/**
 * Catálogo de la tienda en PDF, armado como un libro para compartir por
 * WhatsApp:
 *   - portada con logo, nombre de la tienda y la categoría elegida;
 *   - índice (si hay varias categorías) con enlaces a cada capítulo;
 *   - un capítulo por categoría con los productos en cuadrícula: foto,
 *     nombre, precio (con oferta si la hay) y casillas de Cantidad y Total
 *     para que el cliente arme su pedido;
 *   - contraportada «Mi pedido» con el total general y cómo enviarlo.
 *
 * Los productos y precios son los de la tienda online (API pública del
 * storefront), así el catálogo coincide con lo que el cliente ve en la web.
 * Todo se genera en el navegador con jsPDF.
 */

import type jsPDF from "jspdf";
import {
  calculateDiscountedPrice,
  parseProductImages,
  type StoreCategory,
  type StoreConfig,
  type StoreProduct,
} from "./storefront-api";
import { storeTheme } from "./store-theme";
import { formatCurrency } from "./utils";

export interface CatalogPdfInput {
  config: StoreConfig;
  slug: string;
  /** Categorías a incluir, en orden. */
  categories: StoreCategory[];
  /** Productos de esas categorías (se agrupan por category_id). */
  products: StoreProduct[];
  /** Título de la portada: nombre de la categoría o «Catálogo completo». */
  subtitle: string;
  /** Avance de la carga de fotos (0–1). */
  onProgress?: (done: number, total: number) => void;
}

// A4 vertical, en milímetros.
const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 12;
const HEADER_H = 20;
const FOOTER_H = 12;
const COLS = 2;
const ROWS = 4;
const PER_PAGE = COLS * ROWS;
const GAP = 5;
const CARD_W = (PAGE_W - MARGIN * 2 - GAP * (COLS - 1)) / COLS;
const CARD_H = (PAGE_H - MARGIN - HEADER_H - FOOTER_H - MARGIN / 2 - GAP * (ROWS - 1)) / ROWS;
const IMG = 38;

const NO_CATEGORY = "__sin_categoria__";

type Rgb = [number, number, number];

function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 124, 128];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Mezcla un color con blanco (t = 0 → color, 1 → blanco). */
function tint([r, g, b]: Rgb, t: number): Rgb {
  return [r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t].map(Math.round) as Rgb;
}

/** En Cloudinary pide la foto ya pequeña y cuadrada, para no bajar originales enormes. */
function thumbUrl(url: string): string {
  if (url.includes("res.cloudinary.com") && url.includes("/upload/")) {
    return url.replace("/upload/", "/upload/w_400,h_400,c_pad,b_white,f_jpg,q_75/");
  }
  return url;
}

/**
 * Descarga una imagen y la deja como JPEG cuadrado de 300 px sobre fondo
 * blanco (contenida, sin recortar). Devuelve null si no se pudo (CORS, 404…).
 */
async function loadImage(url: string, size = 300): Promise<string | null> {
  try {
    const res = await fetch(thumbUrl(url), { mode: "cors" });
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    const scale = Math.min(size / bitmap.width, size / bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
    bitmap.close?.();
    return canvas.toDataURL("image/jpeg", 0.8);
  } catch {
    return null;
  }
}

/** Carga varias imágenes con un máximo de peticiones a la vez. */
async function loadImages(
  urls: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<Map<string, string | null>> {
  const unique = Array.from(new Set(urls));
  const result = new Map<string, string | null>();
  let index = 0;
  let done = 0;
  onProgress?.(0, unique.length);
  const worker = async () => {
    while (index < unique.length) {
      const url = unique[index++];
      result.set(url, await loadImage(url));
      done++;
      onProgress?.(done, unique.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, unique.length) }, worker));
  return result;
}

interface Chapter {
  name: string;
  products: StoreProduct[];
  firstPage: number;
}

function finalPrice(p: StoreProduct): number {
  const d = p.discount_percentage ?? 0;
  return d > 0 ? Math.round(calculateDiscountedPrice(p.sale_price, d)) : p.sale_price;
}

/** Agrupa los productos en capítulos según el orden de las categorías. */
function buildChapters(categories: StoreCategory[], products: StoreProduct[]): Omit<Chapter, "firstPage">[] {
  const byCategory = new Map<string, StoreProduct[]>();
  for (const p of products) {
    const key = p.category_id || NO_CATEGORY;
    const list = byCategory.get(key) ?? [];
    list.push(p);
    byCategory.set(key, list);
  }
  const sortByName = (list: StoreProduct[]) =>
    [...list].sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }));

  const chapters: Omit<Chapter, "firstPage">[] = [];
  for (const c of categories) {
    const list = byCategory.get(c.id);
    if (list?.length) chapters.push({ name: c.name, products: sortByName(list) });
    byCategory.delete(c.id);
  }
  // Productos sin categoría (o de categorías no listadas) al final.
  const rest = Array.from(byCategory.values()).flat();
  if (rest.length) chapters.push({ name: "Otros productos", products: sortByName(rest) });
  return chapters;
}

export function catalogFileName(storeName: string, subtitle: string): string {
  const clean = (s: string) =>
    s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, " ").trim();
  return `Catalogo ${clean(storeName)} - ${clean(subtitle)}.pdf`.replace(/\s+/g, " ");
}

export async function generateCatalogPdf(input: CatalogPdfInput): Promise<{ blob: Blob; fileName: string; pages: number; products: number }> {
  const { config, slug, categories, products, subtitle, onProgress } = input;
  const storeName = config.store_name?.trim() || "Mi tienda";
  const brand = hexToRgb(storeTheme(config).primary);
  const brandSoft = tint(brand, 0.88);
  const storeUrl = `https://posib.dev/store/${slug}`;

  const baseChapters = buildChapters(categories, products);
  if (baseChapters.length === 0) {
    throw new Error("No hay productos con existencias para mostrar en el catálogo.");
  }

  // Fotos: la primera de cada producto + el logo.
  const imageUrls = baseChapters.flatMap((c) =>
    c.products.map((p) => parseProductImages(p.images)[0]).filter(Boolean),
  ) as string[];
  if (config.store_logo_url) imageUrls.push(config.store_logo_url);
  const images = await loadImages(imageUrls, onProgress);

  // Páginas: portada (1), índice (2, solo con varios capítulos), capítulos, contraportada.
  const hasIndex = baseChapters.length > 1;
  let page = hasIndex ? 3 : 2;
  const chapters: Chapter[] = baseChapters.map((c) => {
    const chapter = { ...c, firstPage: page };
    page += Math.ceil(c.products.length / PER_PAGE);
    return chapter;
  });
  const orderPage = page;
  const totalPages = orderPage;
  const totalProducts = chapters.reduce((n, c) => n + c.products.length, 0);

  const JsPDF = (await import("jspdf")).default;
  const doc: jsPDF = new JsPDF({ unit: "mm", format: "a4", orientation: "portrait" });

  const setFill = (c: Rgb) => doc.setFillColor(c[0], c[1], c[2]);
  const setText = (c: Rgb) => doc.setTextColor(c[0], c[1], c[2]);
  const setDraw = (c: Rgb) => doc.setDrawColor(c[0], c[1], c[2]);
  const GRAY: Rgb = [100, 100, 100];
  const DARK: Rgb = [30, 30, 30];
  const LINE: Rgb = [215, 215, 215];

  const footer = (n: number) => {
    setDraw(LINE);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, PAGE_H - FOOTER_H, PAGE_W - MARGIN, PAGE_H - FOOTER_H);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    setText(GRAY);
    doc.text(storeName, MARGIN, PAGE_H - FOOTER_H + 5);
    doc.text(`Página ${n} de ${totalPages}`, PAGE_W - MARGIN, PAGE_H - FOOTER_H + 5, { align: "right" });
  };

  // ── Portada ───────────────────────────────────────────────────────────
  setFill(brand);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");
  // Lomo del libro
  setFill(tint(brand, 0.25));
  doc.rect(0, 0, 10, PAGE_H, "F");

  let y = 60;
  const logo = config.store_logo_url ? images.get(config.store_logo_url) : null;
  if (logo) {
    setFill([255, 255, 255]);
    doc.roundedRect(PAGE_W / 2 - 25, y - 5, 50, 50, 6, 6, "F");
    doc.addImage(logo, "JPEG", PAGE_W / 2 - 21, y - 1, 42, 42);
    y += 62;
  } else {
    y += 20;
  }
  setText([255, 255, 255]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(30);
  const nameLines = doc.splitTextToSize(storeName, PAGE_W - 50);
  doc.text(nameLines, PAGE_W / 2, y, { align: "center" });
  y += nameLines.length * 12 + 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(14);
  doc.text("CATÁLOGO DE PRODUCTOS", PAGE_W / 2, y, { align: "center", charSpace: 1 });
  y += 8;
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.6);
  doc.line(PAGE_W / 2 - 30, y, PAGE_W / 2 + 30, y);
  y += 12;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text(doc.splitTextToSize(subtitle, PAGE_W - 50), PAGE_W / 2, y, { align: "center" });

  // Pie de portada: contacto, fecha y enlace
  const today = new Date().toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  const contact = [
    config.store_whatsapp && `WhatsApp: ${config.store_whatsapp}`,
    [config.store_address, config.store_city].filter(Boolean).join(", "),
  ].filter(Boolean) as string[];
  let fy = PAGE_H - 48;
  for (const line of contact) {
    doc.text(line, PAGE_W / 2, fy, { align: "center" });
    fy += 6;
  }
  doc.text(`${totalProducts} productos · Precios a ${today}`, PAGE_W / 2, fy, { align: "center" });
  fy += 6;
  doc.setFont("helvetica", "bold");
  doc.textWithLink(storeUrl, PAGE_W / 2 - doc.getTextWidth(storeUrl) / 2, fy, { url: storeUrl });

  // ── Índice ────────────────────────────────────────────────────────────
  if (hasIndex) {
    doc.addPage();
    setText(brand);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(24);
    doc.text("Contenido", MARGIN, MARGIN + 18);
    setFill(brand);
    doc.rect(MARGIN, MARGIN + 22, 30, 1.2, "F");

    let iy = MARGIN + 38;
    doc.setFontSize(12);
    const allEntries = [
      ...chapters.map((c) => ({ name: c.name, detail: `${c.products.length} productos`, page: c.firstPage })),
      { name: "Mi pedido", detail: "Hoja para enviar tu pedido", page: orderPage },
    ];
    for (const entry of allEntries) {
      if (iy > PAGE_H - FOOTER_H - 10) break;
      doc.setFont("helvetica", "bold");
      setText(DARK);
      doc.textWithLink(entry.name, MARGIN, iy, { pageNumber: entry.page });
      const nameW = doc.getTextWidth(entry.name);
      doc.setFont("helvetica", "normal");
      setText(GRAY);
      doc.setFontSize(9);
      doc.text(entry.detail, MARGIN + nameW + 3, iy);
      const detailW = doc.getTextWidth(entry.detail);
      doc.setFontSize(12);
      setText(brand);
      doc.setFont("helvetica", "bold");
      doc.text(String(entry.page), PAGE_W - MARGIN, iy, { align: "right" });
      // Línea punteada hasta el número
      setDraw(LINE);
      doc.setLineDashPattern([0.6, 1.2], 0);
      doc.line(MARGIN + nameW + detailW + 6, iy, PAGE_W - MARGIN - 10, iy);
      doc.setLineDashPattern([], 0);
      doc.link(MARGIN, iy - 5, PAGE_W - MARGIN * 2, 7, { pageNumber: entry.page });
      iy += 11;
    }

    setText(GRAY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(
      doc.splitTextToSize(
        "Toca el nombre de una categoría para ir a ella. Escribe en cada producto la cantidad que quieres y el total; al final, en «Mi pedido», suma todo y envíanos una foto por WhatsApp.",
        PAGE_W - MARGIN * 2,
      ),
      MARGIN,
      PAGE_H - FOOTER_H - 14,
    );
    footer(2);
  }

  // ── Capítulos ─────────────────────────────────────────────────────────
  const drawCard = (p: StoreProduct, x: number, cy: number) => {
    setDraw(LINE);
    doc.setLineWidth(0.3);
    setFill([255, 255, 255]);
    doc.roundedRect(x, cy, CARD_W, CARD_H, 3, 3, "FD");

    // Foto
    const imgUrl = parseProductImages(p.images)[0];
    const img = imgUrl ? images.get(imgUrl) : null;
    const ix = x + 3;
    const iy = cy + 3;
    if (img) {
      doc.addImage(img, "JPEG", ix, iy, IMG, IMG, undefined, "FAST");
    } else {
      setFill(brandSoft);
      doc.roundedRect(ix, iy, IMG, IMG, 2, 2, "F");
      setText(brand);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(26);
      doc.text(p.name.trim().charAt(0).toUpperCase() || "?", ix + IMG / 2, iy + IMG / 2 + 3, { align: "center" });
    }

    // Oferta
    const discount = p.discount_percentage ?? 0;
    if (discount > 0) {
      doc.setFillColor(220, 38, 38);
      doc.roundedRect(ix + 1, iy + 1, 14, 6, 1.5, 1.5, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.text(`-${Math.round(discount)}%`, ix + 8, iy + 5.2, { align: "center" });
    }

    // Nombre (máx. 4 líneas)
    const tx = ix + IMG + 3;
    const tw = x + CARD_W - tx - 3;
    setText(DARK);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    let lines: string[] = doc.splitTextToSize(p.name, tw);
    if (lines.length > 4) {
      lines = lines.slice(0, 4);
      lines[3] = lines[3].replace(/.{0,2}$/, "…");
    }
    doc.text(lines, tx, cy + 7);

    // Precio
    const price = finalPrice(p);
    let py = cy + 7 + lines.length * 4 + 3;
    if (discount > 0) {
      setText(GRAY);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      const old = formatCurrency(p.sale_price);
      doc.text(old, tx, py);
      const ow = doc.getTextWidth(old);
      setDraw(GRAY);
      doc.setLineWidth(0.2);
      doc.line(tx, py - 1, tx + ow, py - 1);
      py += 5;
    }
    setText(brand);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(formatCurrency(price), tx, py);

    // Casillas para el pedido: Cantidad y Total
    const boxY = cy + CARD_H - 13;
    setFill(brandSoft);
    doc.roundedRect(x + 3, boxY, CARD_W - 6, 10, 2, 2, "F");
    setText(GRAY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text("Cantidad", x + 6, boxY + 6.3);
    setFill([255, 255, 255]);
    setDraw(LINE);
    doc.roundedRect(x + 18, boxY + 2, 16, 6, 1, 1, "FD");
    doc.text("Total $", x + 38, boxY + 6.3);
    // En PDF el color del texto es el mismo color de relleno: hay que volver al blanco.
    setFill([255, 255, 255]);
    doc.roundedRect(x + 48, boxY + 2, CARD_W - 54, 6, 1, 1, "FD");
  };

  for (const chapter of chapters) {
    const pages = Math.ceil(chapter.products.length / PER_PAGE);
    for (let i = 0; i < pages; i++) {
      doc.addPage();
      const pageNo = chapter.firstPage + i;
      // Encabezado del capítulo
      setFill(brand);
      doc.rect(0, 0, PAGE_W, MARGIN + HEADER_H - 6, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(16);
      doc.text(chapter.name, MARGIN, MARGIN + 8);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.text(
        pages > 1 ? `${chapter.products.length} productos · hoja ${i + 1} de ${pages}` : `${chapter.products.length} productos`,
        PAGE_W - MARGIN,
        MARGIN + 8,
        { align: "right" },
      );

      const slice = chapter.products.slice(i * PER_PAGE, (i + 1) * PER_PAGE);
      slice.forEach((p, k) => {
        const col = k % COLS;
        const row = Math.floor(k / COLS);
        drawCard(p, MARGIN + col * (CARD_W + GAP), MARGIN + HEADER_H + row * (CARD_H + GAP));
      });
      footer(pageNo);
    }
  }

  // ── Contraportada: Mi pedido ──────────────────────────────────────────
  doc.addPage();
  setFill(brand);
  doc.rect(0, 0, PAGE_W, MARGIN + HEADER_H - 6, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("Mi pedido", MARGIN, MARGIN + 8);

  let oy = MARGIN + HEADER_H + 8;
  setText(DARK);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  for (const label of ["Nombre", "Teléfono", "Dirección de entrega"]) {
    doc.text(`${label}:`, MARGIN, oy);
    setDraw(LINE);
    doc.line(MARGIN + doc.getTextWidth(`${label}:`) + 3, oy + 0.5, PAGE_W - MARGIN, oy + 0.5);
    oy += 10;
  }

  // Tabla de resumen para copiar lo marcado
  oy += 2;
  const colX = [MARGIN, MARGIN + 100, MARGIN + 130];
  setFill(brandSoft);
  doc.rect(MARGIN, oy, PAGE_W - MARGIN * 2, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  setText(DARK);
  doc.text("Producto", colX[0] + 2, oy + 5.5);
  doc.text("Cantidad", colX[1] + 2, oy + 5.5);
  doc.text("Total", colX[2] + 2, oy + 5.5);
  oy += 8;
  setDraw(LINE);
  const rows = 14;
  for (let r = 0; r < rows; r++) {
    doc.line(MARGIN, oy + 8, PAGE_W - MARGIN, oy + 8);
    oy += 8;
  }
  doc.line(colX[1], oy - rows * 8 - 8, colX[1], oy);
  doc.line(colX[2], oy - rows * 8 - 8, colX[2], oy);

  oy += 6;
  setFill(brand);
  doc.roundedRect(colX[2] - 40, oy, PAGE_W - MARGIN - colX[2] + 40, 12, 2, 2, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.text("TOTAL DEL PEDIDO  $", colX[2] - 37, oy + 7.8);

  oy += 24;
  setText(DARK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("¿Cómo pedir?", MARGIN, oy);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  const steps = [
    "1. Escribe en cada producto la cantidad que quieres y su total (precio × cantidad).",
    "2. Copia aquí lo que pediste y suma el total del pedido.",
    config.store_whatsapp
      ? `3. Envía una foto de esta hoja por WhatsApp al ${config.store_whatsapp}.`
      : "3. Envíanos una foto de esta hoja por WhatsApp.",
    "También puedes pedir en línea desde nuestra tienda:",
  ];
  oy += 6;
  for (const s of steps) {
    const l = doc.splitTextToSize(s, PAGE_W - MARGIN * 2);
    doc.text(l, MARGIN, oy);
    oy += l.length * 5;
  }
  setText(brand);
  doc.setFont("helvetica", "bold");
  doc.textWithLink(storeUrl, MARGIN, oy, { url: storeUrl });
  setText(GRAY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text("Precios sujetos a cambio y a disponibilidad.", MARGIN, oy + 7);
  footer(orderPage);

  return {
    blob: doc.output("blob"),
    fileName: catalogFileName(storeName, subtitle),
    pages: totalPages,
    products: totalProducts,
  };
}
