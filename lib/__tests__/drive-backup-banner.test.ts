import { pickDriveBanner, freeMegabytes, type DriveBackupStatus } from '../drive-backup-banner';

const NOW = Date.parse('2026-12-24T15:00:00Z'); // 24 dic, 10 AM Colombia
const DAY = 24 * 60 * 60 * 1000;

const status = (extra: Partial<DriveBackupStatus> = {}): DriveBackupStatus => ({
  connected: true,
  enabled: true,
  connected_at: '2026-11-01T12:00:00.000Z',
  last_uploaded_date: '2026-12-23',
  alert: null,
  storage: null,
  ...extra,
});

describe('aviso del respaldo en Drive', () => {
  it('a quien no lo ha conectado le pide conectarlo', () => {
    expect(pickDriveBanner(status({ connected: false }), NOW)).toBe('connect');
  });

  it('con la API vieja (sin desplegar) no muestra nada', () => {
    const old = { ...status({ connected: false }) } as Partial<DriveBackupStatus>;
    delete old.last_uploaded_date;
    expect(pickDriveBanner(old as DriveBackupStatus, NOW)).toBeNull();
  });

  it('sin problemas no muestra nada', () => {
    expect(pickDriveBanner(status(), NOW)).toBeNull();
    expect(pickDriveBanner(null, NOW)).toBeNull();
  });

  it('Drive lleno y sin permiso van primero', () => {
    expect(pickDriveBanner(status({ alert: { code: 'storage_full', at: null }, last_uploaded_date: '2026-12-01' }), NOW)).toBe('storage_full');
    expect(pickDriveBanner(status({ alert: { code: 'reconnect', at: null } }), NOW)).toBe('reconnect');
    expect(pickDriveBanner(status({ alert: { code: 'storage_low', at: null } }), NOW)).toBe('storage_low');
  });

  it('copias sin guardar hace más de 2 días', () => {
    expect(pickDriveBanner(status({ last_uploaded_date: '2026-12-21' }), NOW)).toBe('failing');
    expect(pickDriveBanner(status({ last_uploaded_date: '2026-12-22' }), NOW)).toBeNull();
    // Recién conectado: todavía no hay copia, no es falla.
    expect(pickDriveBanner(status({ last_uploaded_date: null, connected_at: '2026-12-23T20:00:00.000Z' }), NOW)).toBeNull();
    expect(pickDriveBanner(status({ last_uploaded_date: null, connected_at: '2026-12-10T20:00:00.000Z' }), NOW)).toBe('failing');
  });

  it('si el tendero pausó el respaldo no se le insiste', () => {
    expect(pickDriveBanner(status({ enabled: false, last_uploaded_date: '2026-12-01' }), NOW)).toBeNull();
  });

  it('cerrar lo esconde por un tiempo', () => {
    const s = status({ connected: false });
    expect(pickDriveBanner(s, NOW, { connect: NOW + DAY })).toBeNull();
    expect(pickDriveBanner(s, NOW, { connect: NOW - 1 })).toBe('connect');
    // Cerrar un aviso no esconde otro distinto.
    expect(pickDriveBanner(status({ alert: { code: 'storage_full', at: null } }), NOW, { connect: NOW + DAY })).toBe('storage_full');
  });

  it('MB libres', () => {
    expect(freeMegabytes({ limit: 100 * 1024 * 1024, usage: 40 * 1024 * 1024, checked_at: null })).toBe(60);
    expect(freeMegabytes({ limit: null, usage: 1, checked_at: null })).toBeNull();
    expect(freeMegabytes(null)).toBeNull();
  });
});
