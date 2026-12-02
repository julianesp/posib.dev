import { fetchGemini, GEMINI_MODELS, GeminiTimeoutError } from '../gemini-model';

// Un fetch que nunca responde hasta que se aborta (modelo saturado "colgado").
function hangingFetch(_url: string, init?: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
  });
}

describe('fetchGemini', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('si un modelo se cuelga, pasa al siguiente', async () => {
    const calls: string[] = [];
    global.fetch = jest.fn((url: string, init?: RequestInit) => {
      calls.push(url);
      if (calls.length === 1) return hangingFetch(url, init);
      return Promise.resolve(new Response('{}', { status: 200 }));
    }) as unknown as typeof fetch;

    const res = await fetchGemini('k', { method: 'POST' }, { perModelTimeoutMs: 50 });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain(GEMINI_MODELS[1]);
  });

  it('si ninguno responde a tiempo, lanza GeminiTimeoutError', async () => {
    global.fetch = jest.fn(hangingFetch) as unknown as typeof fetch;
    await expect(
      fetchGemini('k', { method: 'POST' }, { perModelTimeoutMs: 30, totalTimeoutMs: 1100 }),
    ).rejects.toBeInstanceOf(GeminiTimeoutError);
  });

  it('con 503 prueba el siguiente y devuelve el último error si todos fallan', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve(new Response('{}', { status: 503 })),
    ) as unknown as typeof fetch;
    const res = await fetchGemini('k', { method: 'POST' });
    expect(res.status).toBe(503);
    expect(global.fetch).toHaveBeenCalledTimes(GEMINI_MODELS.length);
  });
});
