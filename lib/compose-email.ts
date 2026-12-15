// Abrir un correo ya escrito (recordatorios de fiado, etc.).
//
// Un enlace "mailto:" abre el programa de correo que tenga configurado el
// computador (ej. privateemail.com) y no el Gmail que usan casi todos los
// tenderos. Por eso:
// - En computador se abre Gmail (redactar) en una pestaña nueva, con el
//   destinatario, el asunto y el mensaje ya escritos.
// - En celular se usa "mailto:", que abre la app de correo del teléfono
//   (en Android casi siempre es la app de Gmail).

/** Enlace de Gmail para redactar un correo con todo listo. */
export function gmailComposeUrl(to: string, subject: string, body: string): string {
  const params = new URLSearchParams({ view: 'cm', fs: '1', to, su: subject, body });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

/** Enlace "mailto:" con asunto y mensaje (espacios como %20, no "+"). */
export function mailtoUrl(to: string, subject: string, body: string): string {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Celular o tableta: ahí "mailto:" abre la app de correo (Gmail). */
export function isMobileDevice(userAgent: string): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
}

export function openEmailCompose(to: string, subject: string, body: string): void {
  if (isMobileDevice(navigator.userAgent)) {
    window.location.href = mailtoUrl(to, subject, body);
    return;
  }
  window.open(gmailComposeUrl(to, subject, body), '_blank', 'noopener,noreferrer');
}
