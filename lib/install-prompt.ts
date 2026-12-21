/**
 * Aviso de instalación de posib como app (PWA) compartido por toda la app.
 *
 * Chrome y Edge disparan `beforeinstallprompt` UNA sola vez, apenas carga la
 * página. Si el botón que lo usa (p. ej. Configuración) se monta después, ya
 * se lo perdió. Por eso el evento se guarda aquí, a nivel de módulo, y lo leen
 * todos los botones de "Descargar posib". Este módulo lo importa el aviso de
 * instalar del panel, que carga con el layout, así que siempre llega a tiempo.
 */
import { useSyncExternalStore } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let justInstalled = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // sin la barrita automática del navegador
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    justInstalled = true;
    emit();
  });
}

/** true si la página corre como app instalada (ventana propia). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/** Abre el aviso de instalar del navegador. Un aviso solo se puede usar una vez. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const e = deferred;
  if (!e) return 'unavailable';
  deferred = null;
  emit();
  await e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome === 'accepted') justInstalled = true;
  emit();
  return outcome;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

type Snapshot = 'lista' | 'recien-instalada' | 'nada';
const snapshot = (): Snapshot => (justInstalled ? 'recien-instalada' : deferred ? 'lista' : 'nada');

/** Estado del aviso: 'lista' (se puede instalar ya), 'recien-instalada' o 'nada'. */
export function useInstallPrompt(): Snapshot {
  return useSyncExternalStore(subscribe, snapshot, () => 'nada');
}
