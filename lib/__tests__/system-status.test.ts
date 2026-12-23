import {
  summarizeSystemStatus,
  timeCheck,
  countTrialsEndingSoon,
  SLOW_MS,
} from '@/lib/system-status';

describe('summarizeSystemStatus', () => {
  const now = 1_700_000_000_000;

  it('operativo cuando API y base responden rápido', () => {
    const s = summarizeSystemStatus({ ok: true, ms: 120 }, { ok: true, ms: 340 }, now);
    expect(s.level).toBe('ok');
    expect(s.title).toBe('Sistema operativo');
    expect(s.detail).toContain('340 ms');
    expect(s.checkedAt).toBe(now);
  });

  it('lento cuando alguno pasa el límite', () => {
    const s = summarizeSystemStatus({ ok: true, ms: 100 }, { ok: true, ms: SLOW_MS + 500 }, now);
    expect(s.level).toBe('slow');
    expect(s.detail).toContain('3,0 s');
  });

  it('caído si la API no responde, aunque la base sí', () => {
    const s = summarizeSystemStatus({ ok: false, ms: null }, { ok: true, ms: 100 }, now);
    expect(s.level).toBe('down');
    expect(s.title).toBe('La API no responde');
  });

  it('caído si la base falla con la API arriba', () => {
    const s = summarizeSystemStatus({ ok: true, ms: 100 }, { ok: false, ms: null }, now);
    expect(s.level).toBe('down');
    expect(s.title).toBe('Falla la base de datos');
  });
});

describe('timeCheck', () => {
  it('ok cuando la función resuelve', async () => {
    const r = await timeCheck(async () => 'listo');
    expect(r.ok).toBe(true);
    expect(r.ms).not.toBeNull();
  });

  it('falla cuando la función lanza error', async () => {
    const r = await timeCheck(async () => {
      throw new Error('boom');
    });
    expect(r).toEqual({ ok: false, ms: null });
  });

  it('falla y cancela cuando pasa el tiempo límite', async () => {
    let aborted = false;
    const r = await timeCheck(
      (signal) =>
        new Promise((resolve) => {
          signal.addEventListener('abort', () => {
            aborted = true;
          });
          setTimeout(resolve, 200);
        }),
      20
    );
    expect(r.ok).toBe(false);
    expect(aborted).toBe(true);
  });
});

describe('countTrialsEndingSoon', () => {
  const now = new Date(2026, 11, 22, 19, 0); // 22 dic 2026, 7 p. m.
  const at = (d: number) => new Date(2026, 11, d, 10, 0).toISOString();

  it('cuenta solo pruebas que terminan de hoy a 3 días', () => {
    const stores = [
      { subscription_status: 'trial' as const, trial_end_date: at(22) }, // hoy
      { subscription_status: 'trial' as const, trial_end_date: at(25) }, // 3 días
      { subscription_status: 'trial' as const, trial_end_date: at(26) }, // 4 días: no
      { subscription_status: 'trial' as const, trial_end_date: at(20) }, // ya pasó: no
      { subscription_status: 'active' as const, trial_end_date: at(23) }, // no es prueba
      { subscription_status: 'trial' as const }, // sin fecha
    ];
    expect(countTrialsEndingSoon(stores, now)).toBe(2);
  });
});
