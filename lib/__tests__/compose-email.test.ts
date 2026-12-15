import { gmailComposeUrl, isMobileDevice, mailtoUrl } from '../compose-email';

describe('abrir el correo del recordatorio', () => {
  it('en computador arma el enlace de Gmail con destinatario, asunto y mensaje', () => {
    const url = new URL(gmailComposeUrl('ana@gmail.com', 'Recordatorio de pago', 'Hola Ana,\nDebes $5.000'));
    expect(url.origin).toBe('https://mail.google.com');
    expect(url.searchParams.get('view')).toBe('cm');
    expect(url.searchParams.get('to')).toBe('ana@gmail.com');
    expect(url.searchParams.get('su')).toBe('Recordatorio de pago');
    expect(url.searchParams.get('body')).toBe('Hola Ana,\nDebes $5.000');
  });

  it('en celular usa mailto con espacios bien codificados', () => {
    expect(mailtoUrl('ana@gmail.com', 'Recordatorio de pago', 'Hola')).toBe(
      'mailto:ana@gmail.com?subject=Recordatorio%20de%20pago&body=Hola',
    );
  });

  it('distingue celular de computador', () => {
    expect(isMobileDevice('Mozilla/5.0 (Linux; Android 14; SM-A145M) Mobile Safari/537.36')).toBe(true);
    expect(isMobileDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(true);
    expect(isMobileDevice('Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0 Safari/537.36')).toBe(false);
  });
});
