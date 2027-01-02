import { getDriveOwnerProfile } from '../drive-owner-profile';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('getDriveOwnerProfile', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('manda la tienda activa en todas las consultas', async () => {
    const mock = jest.fn(async (url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>)['X-Tenant-ID']).toBe('la_esquina');
      return json({ success: true, data: url.endsWith('/api/user-profiles') ? { id: 'la_esquina' } : {} });
    });
    global.fetch = mock as unknown as typeof fetch;
    await expect(getDriveOwnerProfile('t', 'la_esquina')).resolves.toMatchObject({ id: 'la_esquina' });
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('un empleado no puede conectar su Drive a la tienda del dueño', async () => {
    const mock = jest.fn(async () => json({ success: false }, 403));
    global.fetch = mock as unknown as typeof fetch;
    await expect(getDriveOwnerProfile('t', null)).rejects.toMatchObject({ status: 403 });
    expect(mock).toHaveBeenCalledTimes(1);
  });
});
