import {
  hasSuggestion,
  suggestionsFor,
  toggleSuggestion,
} from '../review-suggestions';

describe('suggestionsFor', () => {
  it('no sugiere nada sin estrellas', () => {
    expect(suggestionsFor(0)).toEqual([]);
  });

  it('cambia las sugerencias según la calificación', () => {
    expect(suggestionsFor(5)).toContain('Lo recomiendo a otras tiendas');
    expect(suggestionsFor(4)).toEqual(suggestionsFor(5));
    expect(suggestionsFor(3)).toContain('Me sirve para el día a día');
    expect(suggestionsFor(1)).toContain('Me cuesta usarlo');
    expect(suggestionsFor(2)).toEqual(suggestionsFor(1));
  });
});

describe('toggleSuggestion', () => {
  it('agrega la sugerencia a un comentario vacío', () => {
    expect(toggleSuggestion('', 'Es fácil de usar')).toBe('Es fácil de usar.');
  });

  it('agrega después de lo que escribió el tendero', () => {
    expect(toggleSuggestion('Muy buena', 'Es fácil de usar')).toBe('Muy buena. Es fácil de usar.');
    expect(toggleSuggestion('¡Me encanta!', 'Es fácil de usar')).toBe('¡Me encanta! Es fácil de usar.');
  });

  it('quita la sugerencia si ya estaba, sin tocar lo demás', () => {
    const text = 'Es fácil de usar. Llevo mejor el fiado de mis clientes. Gracias';
    expect(toggleSuggestion(text, 'Es fácil de usar')).toBe('Llevo mejor el fiado de mis clientes. Gracias');
    expect(toggleSuggestion(text, 'Llevo mejor el fiado de mis clientes')).toBe('Es fácil de usar. Gracias');
    expect(toggleSuggestion('Muy buena. Es fácil de usar.', 'Es fácil de usar')).toBe('Muy buena.');
  });

  it('no confunde una frase más larga con la sugerencia', () => {
    expect(hasSuggestion('Es fácil de usarlo', 'Es fácil de usar')).toBe(false);
    expect(hasSuggestion('es fácil de usar', 'Es fácil de usar')).toBe(true);
  });

  it('no pasa del límite de caracteres', () => {
    const long = 'a'.repeat(495);
    expect(toggleSuggestion(long, 'Es fácil de usar', 500)).toBe(long);
  });
});
