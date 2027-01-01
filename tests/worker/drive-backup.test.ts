/**
 * Respaldo diario a Google Drive: registro de copias, avisos al tendero (Drive
 * lleno, casi lleno, sin permiso), reintento de días atrasados y fallas del
 * sistema que antes pasaban en silencio.
 */
import { Hono } from 'hono';
import { backupAuth, backupPublic } from '../../cloudflare-migration/src/routes/backup';
import {
  nextAlert,
  notifyDriveBackupAlerts,
  runDriveBackups,
  STORAGE_LOW_BYTES,
  type InternalCall,
} from '../../cloudflare-migration/src/utils/drive-backups';
import { D1DatabaseFake } from './helpers/d1-sqlite';

const GB = 1024 ** 3;
const DAY = 24 * 60 * 60 * 1000;

function setup() {
  const db = new D1DatabaseFake();
  db.sqlite.exec('ALTER TABLE user_profiles ADD COLUMN store_name TEXT');

  const emails: Array<{ to: string[]; subject: string; html: string }> = [];
  const telegram: Array<{ chat_id: string; text: string }> = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === 'https://api.resend.com/emails') {
      emails.push(JSON.parse(String(init!.body)));
      return new Response('{}', { status: 200 });
    }
    if (url.includes('api.telegram.org')) {
      telegram.push(JSON.parse(String(init!.body)));
      return new Response('{"ok":true}', { status: 200 });
    }
    throw new Error(`fetch inesperado: ${url}`);
  }) as unknown as typeof fetch;

  // Llamadas del cron a posib.dev (service binding APP).
  const appCalls: Array<{ user_profile_id: string; date: string }> = [];
  let appResponse: (body: { user_profile_id: string; date: string }) => Response = () =>
    new Response(JSON.stringify({ success: true, recorded: true }), { status: 200 });

  const env = {
    DB: db,
    CRON_SECRET: 'secreto',
    APP_URL: 'https://posib.dev',
    TELEGRAM_BOT_TOKEN: 'tg',
    RESEND_API_KEY: 're_test',
    APP: {
      fetch: async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        appCalls.push(body);
        return appResponse(body);
      },
    },
  } as never;

  let tenantId = 'tienda_a';
  const app = new Hono();
  app.use('/api/backup/*', async (c, next) => {
    c.set('tenant' as never, { id: tenantId } as never);
    await next();
  });
  app.route('/api/backup-internal', backupPublic);
  app.route('/api/backup', backupAuth);

  const call = async (method: string, url: string, body?: unknown, secret = 'secreto') => {
    const res = await app.request(
      url,
      {
        method,
        headers: { 'Content-Type': 'application/json', 'X-Cron-Secret': secret },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      env
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, json: (await res.json()) as any };
  };

  const internal: InternalCall = async (path, init) =>
    (await call(init?.method || 'GET', `/api/backup-internal${path}`, init?.body)).json;

  const store = (id: string, extra: Record<string, unknown> = {}) => {
    db.insert('user_profiles', {
      id,
      clerk_user_id: `clerk_${id}`,
      email: `${id}@correo.com`,
      role: 'admin',
      store_name: `Tienda ${id}`,
      ...extra,
    });
  };
  const connect = (id: string, extra: Record<string, unknown> = {}) =>
    db.insert('drive_backup_settings', {
      user_profile_id: id,
      enabled: 1,
      backup_time: '22:00',
      google_email: null,
      google_refresh_token: 'rt',
      drive_folder_id: 'carpeta',
      connected_at: '2026-11-01T12:00:00.000Z',
      ...extra,
    });
  const settingsOf = (id: string) =>
    db.get<Record<string, unknown>>('SELECT * FROM drive_backup_settings WHERE user_profile_id = ?', id)!;

  return {
    db, env, call, internal, store, connect, settingsOf, emails, telegram, appCalls,
    setTenant: (id: string) => { tenantId = id; },
    setAppResponse: (fn: typeof appResponse) => { appResponse = fn; },
  };
}

describe('nextAlert', () => {
  it('Drive lleno o sin permiso quedan como aviso; una falla del sistema no cambia el aviso', () => {
    expect(nextAlert({ current: null, status: 'failed', errorCode: 'storage_full' })).toBe('storage_full');
    expect(nextAlert({ current: null, status: 'failed', errorCode: 'reconnect' })).toBe('reconnect');
    expect(nextAlert({ current: 'storage_full', status: 'failed', errorCode: 'system' })).toBe('storage_full');
    expect(nextAlert({ current: null, status: 'failed', errorCode: 'system' })).toBeNull();
  });

  it('al guardar se quita el aviso, salvo que quede poco espacio', () => {
    expect(nextAlert({ current: 'storage_full', status: 'uploaded', storage: { limit: 15 * GB, usage: 1 * GB } })).toBeNull();
    expect(
      nextAlert({ current: null, status: 'uploaded', storage: { limit: 15 * GB, usage: 15 * GB - STORAGE_LOW_BYTES + 1 } })
    ).toBe('storage_low');
    expect(nextAlert({ current: 'reconnect', status: 'uploaded', storage: null })).toBeNull();
    expect(nextAlert({ current: 'storage_low', status: 'uploaded', storage: null })).toBe('storage_low');
    // Cuenta sin límite de espacio.
    expect(nextAlert({ current: 'storage_low', status: 'uploaded', storage: { limit: null, usage: 5 * GB } })).toBeNull();
  });
});

describe('rutas del respaldo', () => {
  it('las rutas internas piden el CRON_SECRET', async () => {
    const t = setup();
    expect((await t.call('GET', '/api/backup-internal/due?hour=22', undefined, 'otro')).status).toBe(401);
  });

  it('la tienda conectada aparece conectada aunque Google no haya dado el correo', async () => {
    const t = setup();
    t.store('tienda_a');
    t.connect('tienda_a', { google_email: null });
    const { json } = await t.call('GET', '/api/backup/settings');
    expect(json.data.connected).toBe(true);
    expect(json.data.alert).toBeNull();

    t.setTenant('tienda_sin_drive');
    const sin = await t.call('GET', '/api/backup/settings');
    expect(sin.json.data.connected).toBe(false);
  });

  it('Drive lleno: queda el aviso, se ve en la configuración y se quita al guardar la copia', async () => {
    const t = setup();
    t.store('tienda_a');
    t.connect('tienda_a');

    await t.call('POST', '/api/backup-internal/record', {
      user_profile_id: 'tienda_a',
      backup_date: '2026-12-23',
      status: 'failed',
      error_code: 'storage_full',
      error: 'The user\'s Drive storage quota has been exceeded.',
    });
    let s = await t.call('GET', '/api/backup/settings');
    expect(s.json.data.alert.code).toBe('storage_full');
    expect(s.json.data.last_backup.error_code).toBe('storage_full');

    await t.call('POST', '/api/backup-internal/record', {
      user_profile_id: 'tienda_a',
      backup_date: '2026-12-23',
      status: 'uploaded',
      drive_file_id: 'f1',
      sales_count: 4,
      storage: { limit: 15 * GB, usage: 10 * GB },
    });
    s = await t.call('GET', '/api/backup/settings');
    expect(s.json.data.alert).toBeNull();
    expect(s.json.data.storage).toMatchObject({ limit: 15 * GB, usage: 10 * GB });
    expect(s.json.data.last_uploaded_date).toBe('2026-12-23');
    const row = t.db.get<{ status: string; attempts: number }>(
      "SELECT status, attempts FROM drive_backups WHERE backup_date = '2026-12-23'"
    )!;
    expect(row).toEqual({ status: 'uploaded', attempts: 2 });
  });

  it('una copia ya guardada no vuelve a quedar como fallida', async () => {
    const t = setup();
    t.store('tienda_a');
    t.connect('tienda_a');
    const base = { user_profile_id: 'tienda_a', backup_date: '2026-12-23' };
    await t.call('POST', '/api/backup-internal/record', { ...base, status: 'uploaded', sales_count: 3 });
    await t.call('POST', '/api/backup-internal/record', { ...base, status: 'failed', error_code: 'system' });
    const row = t.db.get<{ status: string; sales_count: number }>('SELECT status, sales_count FROM drive_backups')!;
    expect(row).toEqual({ status: 'uploaded', sales_count: 3 });
  });

  it('volver a conectar quita el aviso de permiso', async () => {
    const t = setup();
    t.store('tienda_a');
    t.connect('tienda_a', { alert_code: 'reconnect', alert_notified_at: '2026-12-20T13:00:00.000Z' });
    await t.call('POST', '/api/backup-internal/credentials', {
      user_profile_id: 'tienda_a',
      google_email: 'tendero@gmail.com',
      google_refresh_token: 'rt2',
      drive_folder_id: 'carpeta2',
    });
    expect(t.settingsOf('tienda_a')).toMatchObject({ alert_code: null, alert_notified_at: null, google_email: 'tendero@gmail.com' });
  });

  it('pendientes de un día: no incluye las que conectaron después ni las que perdieron el permiso', async () => {
    const t = setup();
    for (const id of ['vieja', 'nueva', 'sin_permiso', 'guardada']) t.store(id);
    t.connect('vieja');
    t.connect('nueva', { connected_at: '2026-12-21T12:00:00.000Z' });
    t.connect('sin_permiso', { alert_code: 'reconnect' });
    t.connect('guardada');
    t.db.insert('drive_backups', {
      id: 'b1', user_profile_id: 'guardada', backup_date: '2026-12-20', status: 'uploaded', attempts: 1,
    });
    const { json } = await t.call('GET', '/api/backup-internal/pending-yesterday?date=2026-12-20');
    expect(json.data.map((r: { user_profile_id: string }) => r.user_profile_id)).toEqual(['vieja']);
  });
  it('reconectar no borra la fecha de conexión: los días de antes se siguen reintentando', async () => {
    const t = setup();
    t.store('tienda_a');
    t.connect('tienda_a', { alert_code: 'reconnect' });
    await t.call('POST', '/api/backup-internal/credentials', {
      user_profile_id: 'tienda_a',
      google_email: 'tendero@gmail.com',
      google_refresh_token: 'rt2',
      drive_folder_id: 'carpeta',
    });
    expect(t.settingsOf('tienda_a').connected_at).toBe('2026-11-01T12:00:00.000Z');
    const { json } = await t.call('GET', '/api/backup-internal/pending-yesterday?date=2026-12-10');
    expect(json.data.map((r: { user_profile_id: string }) => r.user_profile_id)).toEqual(['tienda_a']);
  });

  it('una tienda con copias guardadas antes de reconectar entra al reintento de esos días', async () => {
    const t = setup();
    t.store('tienda_a');
    // Fecha de conexión ya pisada por una reconexión (como quedó en producción).
    t.connect('tienda_a', { connected_at: '2026-12-28T01:45:00.000Z' });
    t.db.insert('drive_backups', {
      id: 'b1', user_profile_id: 'tienda_a', backup_date: '2026-12-04', status: 'uploaded', attempts: 1,
    });
    const dia = await t.call('GET', '/api/backup-internal/pending-yesterday?date=2026-12-10');
    expect(dia.json.data.map((r: { user_profile_id: string }) => r.user_profile_id)).toEqual(['tienda_a']);
    // Antes de su primera copia no se inventan días.
    const antes = await t.call('GET', '/api/backup-internal/pending-yesterday?date=2026-12-01');
    expect(antes.json.data).toEqual([]);
  });
});

describe('cron del respaldo', () => {
  // 2026-12-24 12:00 UTC = 7 AM en Colombia.
  const SEVEN_AM = Date.parse('2026-12-24T12:00:00Z');

  it('a las 7 AM vuelve a subir los días que faltan, hasta 10 por tienda', async () => {
    const t = setup();
    t.store('tienda_a');
    t.connect('tienda_a', { backup_time: '12:00' });
    // Ya quedó guardado el 22.
    t.db.insert('drive_backups', {
      id: 'b1', user_profile_id: 'tienda_a', backup_date: '2026-12-22', status: 'uploaded', attempts: 1,
    });

    await runDriveBackups(t.env, t.internal, SEVEN_AM);

    const dates = t.appCalls.map((c) => c.date);
    expect(dates).toHaveLength(10);
    expect(dates[0]).toBe('2026-12-23');
    expect(dates).not.toContain('2026-12-22');
    expect(dates).not.toContain('2026-12-24');
  });

  it('si posib.dev no responde bien, el fallo queda registrado y el superadmin recibe un aviso', async () => {
    const t = setup();
    t.store('admin', { is_superadmin: 1, telegram_chat_id: '999' });
    t.store('tienda_a');
    t.connect('tienda_a', { connected_at: '2026-12-22T12:00:00.000Z' });
    t.setAppResponse(() => new Response('<html>Unauthorized</html>', { status: 401 }));

    await runDriveBackups(t.env, t.internal, SEVEN_AM);

    const row = t.db.get<{ status: string; error_code: string; last_error: string }>(
      "SELECT status, error_code, last_error FROM drive_backups WHERE backup_date = '2026-12-23'"
    )!;
    expect(row.status).toBe('failed');
    expect(row.error_code).toBe('system');
    expect(row.last_error).toContain('HTTP 401');
    expect(t.telegram).toHaveLength(1);
    expect(t.telegram[0].chat_id).toBe('999');
    expect(t.telegram[0].text).toContain('Respaldo a Google Drive con fallas');
    // La tienda no recibe aviso por una falla que no es suya.
    expect(t.settingsOf('tienda_a').alert_code).toBeNull();
  });

  it('a la hora elegida respalda el día de hoy', async () => {
    const t = setup();
    t.store('tienda_a');
    t.connect('tienda_a', { backup_time: '22:00' });
    // 2026-12-24 03:00 UTC = 23 dic, 10 PM en Colombia.
    await runDriveBackups(t.env, t.internal, Date.parse('2026-12-24T03:00:00Z'));
    expect(t.appCalls).toEqual([{ user_profile_id: 'tienda_a', date: '2026-12-23' }]);
  });
});

describe('avisos al tendero', () => {
  const EIGHT_AM = Date.parse('2026-12-24T13:00:00Z');

  it('Drive lleno: avisa por Telegram y correo, y no repite hasta 2 días después', async () => {
    const t = setup();
    t.store('tienda_a', { telegram_chat_id: '111', telegram_enabled: 1 });
    t.connect('tienda_a', { alert_code: 'storage_full' });
    t.store('tienda_b');
    t.connect('tienda_b'); // sin problema

    const first = await notifyDriveBackupAlerts(t.env, EIGHT_AM);
    expect(first).toEqual({ stores: 1, telegramSent: 1, emailsSent: 1 });
    expect(t.emails[0].to).toEqual(['tienda_a@correo.com']);
    expect(t.emails[0].subject).toContain('Google Drive está lleno');
    expect(t.emails[0].html).toContain('https://drive.google.com/drive/quota');
    expect(t.telegram[0].text).toContain('Libera espacio');

    expect((await notifyDriveBackupAlerts(t.env, EIGHT_AM + DAY)).stores).toBe(0);
    expect((await notifyDriveBackupAlerts(t.env, EIGHT_AM + 2 * DAY + 1000)).stores).toBe(1);
  });

  it('casi lleno avisa una sola vez; sin permiso pide volver a conectar', async () => {
    const t = setup();
    t.store('poco', {});
    t.connect('poco', { alert_code: 'storage_low', storage_limit_bytes: 15 * GB, storage_usage_bytes: 15 * GB - 50 * 1024 * 1024 });
    t.store('permiso', {});
    t.connect('permiso', { alert_code: 'reconnect' });

    await notifyDriveBackupAlerts(t.env, EIGHT_AM);
    const subjects = t.emails.map((e) => e.subject).sort();
    expect(subjects).toEqual([
      'A tu Google Drive le queda poco espacio',
      'Vuelve a conectar Google Drive para guardar la copia de tus ventas',
    ]);
    expect(t.emails.find((e) => e.to[0].startsWith('poco'))!.html).toContain('50 MB');

    t.emails.length = 0;
    await notifyDriveBackupAlerts(t.env, EIGHT_AM + 3 * DAY);
    expect(t.emails.map((e) => e.to[0])).toEqual(['permiso@correo.com']);
  });

  it('un aviso nuevo se manda aunque ya se hubiera avisado otro', async () => {
    const t = setup();
    t.store('tienda_a');
    t.connect('tienda_a', { alert_code: 'storage_low', alert_notified_at: '2026-12-23T13:00:00.000Z' });
    await t.call('POST', '/api/backup-internal/record', {
      user_profile_id: 'tienda_a', backup_date: '2026-12-24', status: 'failed', error_code: 'storage_full',
    });
    expect(t.settingsOf('tienda_a')).toMatchObject({ alert_code: 'storage_full', alert_notified_at: null });
    expect((await notifyDriveBackupAlerts(t.env, EIGHT_AM)).stores).toBe(1);
  });
});
