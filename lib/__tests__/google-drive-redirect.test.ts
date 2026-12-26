import { buildConsentUrl, googleRedirectUri } from '../google-drive';

describe('redirect_uri del OAuth de Google Drive', () => {
  it('usa el dominio de posib y la ruta del callback', () => {
    expect(googleRedirectUri('https://posib.dev')).toBe('https://posib.dev/api/backup/google/callback');
    expect(googleRedirectUri('https://www.posib.dev')).toBe('https://posib.dev/api/backup/google/callback');
    expect(googleRedirectUri('http://localhost:3000')).toBe('http://localhost:3000/api/backup/google/callback');
  });

  it('la URL de consentimiento lleva ese mismo redirect_uri', () => {
    process.env.GOOGLE_CLIENT_ID = 'cliente.apps.googleusercontent.com';
    const url = new URL(buildConsentUrl('estado', googleRedirectUri('https://posib.dev')));
    expect(url.searchParams.get('redirect_uri')).toBe('https://posib.dev/api/backup/google/callback');
    expect(url.searchParams.get('client_id')).toBe('cliente.apps.googleusercontent.com');
    expect(url.searchParams.get('state')).toBe('estado');
  });
});
