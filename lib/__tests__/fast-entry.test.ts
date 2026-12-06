/**
 * @jest-environment jsdom
 */
import { ACCESS_CACHE_KEY, FAST_ENTRY_SCRIPT, readAccessCache, readClientUat, saveAccessCache } from '../fast-entry';

const setUat = (v: string) => {
  document.cookie = `__client_uat=${v}; path=/`;
};

beforeEach(() => {
  localStorage.clear();
  setUat('0');
  document.documentElement.removeAttribute('data-fast-entry');
  localStorage.setItem('selected_tenant_id', 't1');
});

describe('entrada rápida al dashboard', () => {
  it('lee la cookie de Clerk, también con sufijo de desarrollo', () => {
    expect(readClientUat('a=1; __client_uat=1733400000')).toBe('1733400000');
    expect(readClientUat('__client_uat_Xy12=1733400001; b=2')).toBe('1733400001');
    expect(readClientUat('__client_uat=0')).toBeNull();
    expect(readClientUat('')).toBeNull();
  });

  it('misma sesión → entra directo; sesión nueva → muestra la presentación', () => {
    setUat('100');
    saveAccessCache({ isSuperAdmin: false, isTeamMember: false, subscriptionInfo: { canAccess: true, status: 'active' } });
    expect(readAccessCache()?.subscriptionInfo.status).toBe('active');

    setUat('200'); // inició sesión otra vez
    expect(readAccessCache()).toBeNull();
  });

  it('no usa el caché si cambió de tienda, si pasó mucho tiempo o si fue un error de red', () => {
    setUat('100');
    saveAccessCache({ isSuperAdmin: false, isTeamMember: false, subscriptionInfo: { canAccess: true, status: 'trial' } });
    localStorage.setItem('selected_tenant_id', 't2');
    expect(readAccessCache()).toBeNull();
    localStorage.setItem('selected_tenant_id', 't1');
    expect(readAccessCache(Date.now() + 13 * 3600 * 1000)).toBeNull();

    saveAccessCache({ isSuperAdmin: false, isTeamMember: false, subscriptionInfo: { canAccess: true, status: 'unknown' } });
    // 'unknown' no se guarda: sigue el anterior (trial)
    expect(JSON.parse(localStorage.getItem(ACCESS_CACHE_KEY)!).subscriptionInfo.status).toBe('trial');
  });

  it('el script previo a pintar aplica la misma regla (solo en /dashboard)', () => {
    setUat('100');
    window.history.pushState({}, '', '/');
    saveAccessCache({ isSuperAdmin: false, isTeamMember: false, subscriptionInfo: { canAccess: true, status: 'active' } });
    new Function(FAST_ENTRY_SCRIPT)();
    expect(document.documentElement.hasAttribute('data-fast-entry')).toBe(false);

    window.history.pushState({}, '', '/dashboard/pos');
    saveAccessCache({ isSuperAdmin: false, isTeamMember: false, subscriptionInfo: { canAccess: true, status: 'active' } });
    new Function(FAST_ENTRY_SCRIPT)();
    expect(document.documentElement.hasAttribute('data-fast-entry')).toBe(true);

    document.documentElement.removeAttribute('data-fast-entry');
    setUat('300');
    new Function(FAST_ENTRY_SCRIPT)();
    expect(document.documentElement.hasAttribute('data-fast-entry')).toBe(false);
  });
});
