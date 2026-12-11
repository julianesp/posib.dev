/**
 * @jest-environment jsdom
 */
import {
  ACCENTS,
  ACCENT_INIT_SCRIPT,
  ACCENT_KEY,
  ACCENT_VARS_KEY,
  DEFAULT_ACCENT,
  PALETTE_HUES,
  accentFromHex,
  buildPalette,
  customAccentId,
  findAccent,
  isCustomAccent,
  normalizeHex,
  readStoredAccent,
  setAccent,
} from '../accent';

// Luminancia relativa y contraste WCAG para validar la paleta.
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const root = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  root.removeAttribute('style');
  root.removeAttribute('data-accent');
});

describe('paleta de colores del sistema', () => {
  it('el color por defecto es el teal de posib', () => {
    expect(findAccent(DEFAULT_ACCENT).light.brand).toBe('#007c80');
    expect(findAccent('no-existe').id).toBe('teal');
  });

  it('los ids son únicos', () => {
    expect(new Set(ACCENTS.map((a) => a.id)).size).toBe(ACCENTS.length);
  });

  it.each(ACCENTS.map((a) => [a.name, a] as const))(
    '%s: el texto blanco se lee sobre los botones en claro y en oscuro (AA ≥ 4.5)',
    (_name, accent) => {
      expect(contrast('#ffffff', accent.light.brand)).toBeGreaterThanOrEqual(4.5);
      expect(contrast('#ffffff', accent.dark.brand)).toBeGreaterThanOrEqual(4.5);
    }
  );

  it.each(ACCENTS.map((a) => [a.name, a] as const))(
    '%s: el texto de marca se lee sobre las fichas del tema oscuro (AA ≥ 4.5)',
    (_name, accent) => {
      expect(contrast(accent.dark.text, '#221f1a')).toBeGreaterThanOrEqual(4.5);
    }
  );
});

describe('setAccent', () => {
  it('guarda la elección, la aplica en <html> y avisa a los componentes', () => {
    const listener = jest.fn();
    window.addEventListener('posib-accent-change', listener);

    setAccent('ladrillo');

    expect(localStorage.getItem(ACCENT_KEY)).toBe('ladrillo');
    expect(readStoredAccent()).toBe('ladrillo');
    expect(root.getAttribute('data-accent')).toBe('ladrillo');
    expect(root.style.getPropertyValue('--accent-brand')).toBe('#b4472b');
    expect(root.style.getPropertyValue('--accent-dark-text')).toBe('#f0997f');
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('posib-accent-change', listener);
  });

  it('un id desconocido cae en el color por defecto', () => {
    setAccent('fucsia-neon');
    expect(readStoredAccent()).toBe('teal');
  });
});

describe('ACCENT_INIT_SCRIPT (antes del primer render)', () => {
  it('aplica el color guardado sin esperar a React', () => {
    localStorage.setItem(ACCENT_KEY, 'mar');
    new Function(ACCENT_INIT_SCRIPT)();
    expect(root.getAttribute('data-accent')).toBe('mar');
    expect(root.style.getPropertyValue('--accent-brand')).toBe('#1f5fbf');
  });

  it('sin elección guardada no toca nada (queda el teal del CSS)', () => {
    new Function(ACCENT_INIT_SCRIPT)();
    expect(root.getAttribute('data-accent')).toBeNull();
    expect(root.style.getPropertyValue('--accent-brand')).toBe('');
  });
});


describe('colores a medida (paleta completa y selector)', () => {
  it('reconoce y normaliza los colores', () => {
    expect(isCustomAccent('custom:#1a2b3c')).toBe(true);
    expect(isCustomAccent('custom:#12')).toBe(false);
    expect(isCustomAccent('custom:rojo')).toBe(false);
    expect(isCustomAccent('teal')).toBe(false);
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('1A2B3C')).toBe('#1a2b3c');
    expect(normalizeHex('basura')).toBe('#007c80'); // vuelve al teal
    expect(customAccentId('#ABCDEF')).toBe('custom:#abcdef');
  });

  it('un id inválido no rompe nada: cae al teal', () => {
    expect(findAccent('custom:<script>').id).toBe('teal');
  });

  it('un color a medida se encuentra por su id', () => {
    const accent = findAccent('custom:#8a3b8f');
    expect(accent.light.brand).toBe('#8a3b8f');
    expect(accent.name).toBe('Color propio');
  });

  it.each(['#ffeb3b', '#ffff00', '#00ffff', '#ffffff', '#000000', '#7fff00', '#ff69b4', '#a3e635'])(
    '%s: aunque sea clarísimo, el texto blanco se lee en día y en noche (AA ≥ 4.5)',
    (hex) => {
      const accent = accentFromHex(hex);
      expect(contrast('#ffffff', accent.light.brand)).toBeGreaterThanOrEqual(4.5);
      expect(contrast('#ffffff', accent.dark.brand)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(accent.dark.text, '#221f1a')).toBeGreaterThanOrEqual(4.5);
    }
  );

  it('un color que ya se lee bien no se altera', () => {
    expect(accentFromHex('#1f5fbf').light.brand).toBe('#1f5fbf');
  });

  it('el hover es más oscuro que el botón', () => {
    const accent = accentFromHex('#2f7d32');
    expect(luminance(accent.light.hover)).toBeLessThan(luminance(accent.light.brand));
  });
});

describe('paleta completa', () => {
  const palette = buildPalette();
  const all = palette.flat();

  it('tiene 5 filas de 12 casillas (4 intensidades + neutros)', () => {
    expect(palette).toHaveLength(5);
    palette.forEach((row) => expect(row).toHaveLength(PALETTE_HUES.length));
  });

  it('todas las casillas son colores válidos y distintos entre sí', () => {
    all.forEach((hex) => expect(hex).toMatch(/^#[0-9a-f]{6}$/));
    expect(new Set(all).size).toBe(all.length);
  });

  it.each(all.map((hex) => [hex] as const))(
    '%s ya cumple el contraste: lo que ves es lo que obtienes',
    (hex) => {
      expect(contrast('#ffffff', hex)).toBeGreaterThanOrEqual(4.5);
      expect(accentFromHex(hex).light.brand).toBe(hex);
    }
  );
});

describe('guardado de un color a medida', () => {
  it('guarda el id y las variables para el arranque sin parpadeo', () => {
    setAccent('custom:#8a3b8f');
    expect(localStorage.getItem(ACCENT_KEY)).toBe('custom:#8a3b8f');
    expect(JSON.parse(localStorage.getItem(ACCENT_VARS_KEY)!)['--accent-brand']).toBe('#8a3b8f');
    expect(root.style.getPropertyValue('--accent-brand')).toBe('#8a3b8f');
    expect(root.getAttribute('data-accent')).toBe('custom');
  });

  it('al volver a un color de la lista se borran las variables sobrantes', () => {
    setAccent('custom:#8a3b8f');
    setAccent('mar');
    expect(localStorage.getItem(ACCENT_VARS_KEY)).toBeNull();
    expect(root.getAttribute('data-accent')).toBe('mar');
  });

  it('el script de arranque aplica el color a medida', () => {
    setAccent('custom:#8a3b8f');
    root.removeAttribute('style');
    root.removeAttribute('data-accent');
    new Function(ACCENT_INIT_SCRIPT)();
    expect(root.style.getPropertyValue('--accent-brand')).toBe('#8a3b8f');
    expect(root.getAttribute('data-accent')).toBe('custom');
  });
});
