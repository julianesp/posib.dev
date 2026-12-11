/**
 * Color del sistema elegido por cada tendero.
 *
 * Es la única fuente de la paleta. Cada acento define su versión para el tema
 * claro y para el oscuro; se aplican como variables CSS (--accent-*) en <html>
 * y globals.css las convierte en --brand/--primary/--ring según el tema activo.
 * Todo el sistema usa esas variables (bg-brand, text-brand, ring-brand…), así
 * que el color cambia en todas las pantallas y en ambos temas.
 *
 * La tienda pública (/store) no lleva data-theme y conserva siempre el color
 * propio de cada tienda (store_primary_color): el acento no la afecta.
 */

export interface AccentTone {
  brand: string; // fondo de botones, pestañas activas (texto blanco encima)
  hover: string;
  light: string; // tinte suave para fondos de realce
}

export interface Accent {
  id: string;
  name: string;
  light: AccentTone;
  dark: AccentTone & { text: string }; // text: color de marca legible sobre fondo oscuro
}

export const DEFAULT_ACCENT = 'teal';

export const ACCENTS: Accent[] = [
  {
    id: 'teal',
    name: 'Teal posib',
    light: { brand: '#007c80', hover: '#006467', light: '#e6f4f4' },
    dark: { brand: '#007c80', hover: '#00696d', light: 'rgba(0, 124, 128, 0.22)', text: '#3cc4c9' },
  },
  {
    id: 'bosque',
    name: 'Bosque',
    light: { brand: '#2f7d32', hover: '#256428', light: '#e8f3e8' },
    dark: { brand: '#33803a', hover: '#2a6b30', light: 'rgba(51, 128, 58, 0.24)', text: '#7fd283' },
  },
  {
    id: 'mar',
    name: 'Mar',
    light: { brand: '#1f5fbf', hover: '#194c99', light: '#e8effa' },
    dark: { brand: '#2a67c6', hover: '#2357a8', light: 'rgba(42, 103, 198, 0.26)', text: '#8db4f3' },
  },
  {
    id: 'anil',
    name: 'Añil',
    light: { brand: '#4f46c8', hover: '#3f38a3', light: '#eeedfb' },
    dark: { brand: '#5a52cf', hover: '#4b44b3', light: 'rgba(90, 82, 207, 0.28)', text: '#aeaaf6' },
  },
  {
    id: 'ciruela',
    name: 'Ciruela',
    light: { brand: '#8a3b8f', hover: '#6f2f73', light: '#f5eaf5' },
    dark: { brand: '#93429a', hover: '#7c3782', light: 'rgba(147, 66, 154, 0.28)', text: '#dc9fe0' },
  },
  {
    id: 'ladrillo',
    name: 'Ladrillo',
    light: { brand: '#b4472b', hover: '#933a23', light: '#f9ece8' },
    dark: { brand: '#b84d31', hover: '#9c4029', light: 'rgba(184, 77, 49, 0.26)', text: '#f0997f' },
  },
  {
    id: 'ocre',
    name: 'Ocre',
    light: { brand: '#9a5800', hover: '#7d4800', light: '#f8efe2' },
    dark: { brand: '#a35f06', hover: '#8a5005', light: 'rgba(163, 95, 6, 0.28)', text: '#ecb15c' },
  },
  {
    id: 'grafito',
    name: 'Grafito',
    light: { brand: '#3d3a35', hover: '#2a2824', light: '#eeece8' },
    dark: { brand: '#6b665e', hover: '#5b564f', light: 'rgba(214, 209, 199, 0.12)', text: '#d6d1c7' },
  },
];

export const ACCENT_KEY = 'posib-accent';
export const ACCENT_VARS_KEY = 'posib-accent-vars';
export const ACCENT_EVENT = 'posib-accent-change';

// ─── Colores a medida ────────────────────────────────────────────────────────
// Además de los 8 colores de la lista, el tendero puede elegir cualquier color
// (paleta completa o selector). Se guarda como `custom:#rrggbb` en la misma
// columna ui_accent y aquí se genera su tema completo (botón, hover, fondo suave
// y versión para el tema oscuro) cuidando que el texto blanco siempre se lea.

const CUSTOM_RE = /^custom:#([0-9a-f]{6})$/i;
const DARK_SURFACE = '#221f1a'; // fondo de las fichas del tema oscuro (globals.css)

export function isCustomAccent(id: string | null | undefined): boolean {
  return CUSTOM_RE.test(id ?? '');
}

export function customAccentId(hex: string): string {
  return `custom:${normalizeHex(hex)}`;
}

/** '#ABC' | 'abc' | '#aabbcc' → '#aabbcc' (o el teal si no es un color). */
export function normalizeHex(hex: string): string {
  let h = hex.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(h)) h = h.split('').map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/.test(h) ? `#${h}` : ACCENTS[0].light.brand;
}

type Rgb = [number, number, number];
type Hsl = [number, number, number]; // h 0-360, s y l 0-100

function hexToRgb(hex: string): Rgb {
  const h = normalizeHex(hex).slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

function rgbToHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
}

function rgbToHsl([r, g, b]: Rgb): Hsl {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l * 100];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [(h * 60 + 360) % 360, s * 100, l * 100];
}

function hslToRgb([h, s, l]: Hsl): Rgb {
  const sn = s / 100;
  const ln = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

const hslToHex = (hsl: Hsl) => rgbToHex(hslToRgb(hsl));

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE: Rgb = [255, 255, 255];
const MIN_CONTRAST = 4.5; // WCAG AA para texto normal

/** Oscurece el color hasta que el texto blanco encima se lea (AA). */
function darkenForWhiteText([h, s, l]: Hsl): Hsl {
  let light = l;
  // Se mide sobre el color ya redondeado a hex: es el que de verdad se usa.
  const rounded = (v: number) => hexToRgb(hslToHex([h, s, v]));
  while (light > 0 && contrastRatio(rounded(light), WHITE) < MIN_CONTRAST) light -= 0.5;
  return [h, s, Math.max(0, light)];
}

/** Aclara el color hasta que se lea sobre el fondo oscuro (AA). */
function lightenForDarkSurface([h, s, l]: Hsl): Hsl {
  const bg = hexToRgb(DARK_SURFACE);
  let light = l;
  const rounded = (v: number) => hexToRgb(hslToHex([h, s, v]));
  while (light < 100 && contrastRatio(rounded(light), bg) < MIN_CONTRAST) light += 0.5;
  return [h, s, Math.min(100, light)];
}

const customCache = new Map<string, Accent>();

/** Tema completo (claro y oscuro) a partir de un color cualquiera. */
export function accentFromHex(hex: string): Accent {
  const key = normalizeHex(hex);
  const cached = customCache.get(key);
  if (cached) return cached;

  const [h, s, l] = rgbToHsl(hexToRgb(key));
  // Día
  const brand = darkenForWhiteText([h, s, l]);
  const lightBrand = hslToHex(brand);
  const lightHover = hslToHex([brand[0], brand[1], Math.max(0, brand[2] - 8)]);
  const lightTint = hslToHex([h, Math.min(s, 55), 94]);
  // Noche: un poco más claro que el de día para que no se hunda en el fondo oscuro
  const darkBrand = darkenForWhiteText([h, s, Math.min(Math.max(brand[2], 30), 44)]);
  const darkText = lightenForDarkSurface([h, Math.min(s, 70), 70]);
  const [dr, dg, db] = hslToRgb(darkBrand).map(Math.round);

  const accent: Accent = {
    id: customAccentId(key),
    name: 'Color propio',
    light: { brand: lightBrand, hover: lightHover, light: lightTint },
    dark: {
      brand: hslToHex(darkBrand),
      hover: hslToHex([darkBrand[0], darkBrand[1], Math.max(0, darkBrand[2] - 6)]),
      light: `rgba(${dr}, ${dg}, ${db}, 0.26)`,
      text: hslToHex(darkText),
    },
  };
  customCache.set(key, accent);
  return accent;
}

// ─── Paleta completa ─────────────────────────────────────────────────────────
// 12 tonos de color × 4 intensidades + una fila de neutros. Cada casilla ya es un
// color válido (el texto blanco se lee encima): lo que ves es lo que obtienes.

export const PALETTE_HUES = [350, 12, 28, 45, 85, 135, 165, 190, 215, 245, 275, 315];
const PALETTE_SATURATION = 62;
const PALETTE_ROWS = 4;

/** Filas de la paleta, de más clara a más oscura; la última son los neutros. */
export function buildPalette(): string[][] {
  const rows: string[][] = Array.from({ length: PALETTE_ROWS }, () => []);
  for (const hue of PALETTE_HUES) {
    // El tono más claro que todavía deja leer el texto blanco.
    const [, , maxL] = darkenForWhiteText([hue, PALETTE_SATURATION, 70]);
    const step = Math.max(4, Math.min(9, maxL / 3.4));
    for (let row = 0; row < PALETTE_ROWS; row++) {
      rows[row].push(hslToHex([hue, PALETTE_SATURATION, Math.max(8, maxL - row * step)]));
    }
  }
  const neutrals = PALETTE_HUES.map((_, i) => hslToHex([30, 6, 9 + i * 3.1]));
  return [...rows, neutrals];
}

export function findAccent(id: string | null | undefined): Accent {
  const custom = CUSTOM_RE.exec(id ?? '');
  if (custom) return accentFromHex(`#${custom[1]}`);
  return ACCENTS.find((a) => a.id === id) ?? ACCENTS[0];
}

/** Variables CSS de un acento (las mismas que escribe ACCENT_INIT_SCRIPT). */
export function accentVariables(accent: Accent): Record<string, string> {
  return {
    '--accent-brand': accent.light.brand,
    '--accent-brand-hover': accent.light.hover,
    '--accent-brand-light': accent.light.light,
    '--accent-dark-brand': accent.dark.brand,
    '--accent-dark-brand-hover': accent.dark.hover,
    '--accent-dark-brand-light': accent.dark.light,
    '--accent-dark-text': accent.dark.text,
  };
}

export function applyAccent(id: string | null | undefined): void {
  const accent = findAccent(id);
  const root = document.documentElement;
  for (const [name, value] of Object.entries(accentVariables(accent))) {
    root.style.setProperty(name, value);
  }
  root.setAttribute('data-accent', isCustomAccent(accent.id) ? 'custom' : accent.id);
}

export function readStoredAccent(): string {
  try {
    return localStorage.getItem(ACCENT_KEY) || DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}

/** Guarda el acento en este navegador, lo aplica y avisa a los componentes abiertos. */
export function setAccent(id: string): void {
  const accent = findAccent(id);
  try {
    localStorage.setItem(ACCENT_KEY, accent.id);
    // Un color a medida no está en la lista del script de arranque: se guardan
    // sus variables para aplicarlo antes del primer render, sin parpadeo.
    if (isCustomAccent(accent.id)) {
      localStorage.setItem(ACCENT_VARS_KEY, JSON.stringify(accentVariables(accent)));
    } else {
      localStorage.removeItem(ACCENT_VARS_KEY);
    }
  } catch {
    // Sin localStorage el color vale hasta recargar.
  }
  applyAccent(accent.id);
  window.dispatchEvent(new Event(ACCENT_EVENT));
}

export function subscribeAccent(onChange: () => void): () => void {
  window.addEventListener(ACCENT_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(ACCENT_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

// Se ejecuta en <head> antes del primer render para no parpadear con el teal.
export const ACCENT_INIT_SCRIPT = `(function(){try{
var A=${JSON.stringify(Object.fromEntries(ACCENTS.map((a) => [a.id, accentVariables(a)])))};
var id=localStorage.getItem("${ACCENT_KEY}");var v=A[id];
if(!v&&id&&id.indexOf("custom:")===0){try{v=JSON.parse(localStorage.getItem("${ACCENT_VARS_KEY}")||"null")}catch(e){}}
if(!v)return;
var r=document.documentElement;for(var k in v)r.style.setProperty(k,v[k]);
r.setAttribute("data-accent",A[id]?id:"custom");
}catch(e){}})();`;
