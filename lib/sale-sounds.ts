/**
 * Voz y sonidos al vender: todas las opciones de audio del punto de venta en un
 * solo lugar (Configuración → Voz y sonidos al vender, y el aviso de novedad).
 *
 * Se guardan POR EQUIPO (localStorage), no en la cuenta: un computador del
 * mostrador puede hablar y el celular no, y así funcionan también sin internet.
 *  - cashVoice: voz de «¿Con cuánto paga?» (viene encendida).
 *  - cameraBeep: pitido al leer un código con la cámara (viene encendido).
 *  - speakTotal y posSounds: viven en lib/a11y.ts (vienen apagados).
 */
import { useSyncExternalStore } from "react";
import { A11Y_EVENT, getA11yPrefs, setA11yPrefs } from "./a11y";

export const VOICE_KEY = "posib-cash-voice";
export const CAMERA_BEEP_KEY = "posib-camera-beep";
const EVENT = "posib-sale-sounds-change";

export interface SaleSounds {
  cashVoice: boolean;
  cameraBeep: boolean;
  speakTotal: boolean;
  posSounds: boolean;
}

/** Encendido salvo que el tendero lo haya apagado en este equipo. */
function readOn(key: string): boolean {
  try {
    return localStorage.getItem(key) !== "off";
  } catch {
    return true;
  }
}

export function getSaleSounds(): SaleSounds {
  const { speakTotal, posSounds } = getA11yPrefs();
  return {
    cashVoice: readOn(VOICE_KEY),
    cameraBeep: readOn(CAMERA_BEEP_KEY),
    speakTotal: !!speakTotal,
    posSounds: !!posSounds,
  };
}

export function setSaleSounds(patch: Partial<SaleSounds>): void {
  const next = { ...getSaleSounds(), ...patch };
  try {
    localStorage.setItem(VOICE_KEY, next.cashVoice ? "on" : "off");
    localStorage.setItem(CAMERA_BEEP_KEY, next.cameraBeep ? "on" : "off");
  } catch {
    // Sin almacenamiento: no se puede recordar en este equipo.
  }
  if (patch.speakTotal !== undefined || patch.posSounds !== undefined) {
    setA11yPrefs({ ...getA11yPrefs(), speakTotal: next.speakTotal, posSounds: next.posSounds });
  }
  window.dispatchEvent(new Event(EVENT));
}

export const SOUNDS_OFF: SaleSounds = {
  cashVoice: false,
  cameraBeep: false,
  speakTotal: false,
  posSounds: false,
};

export const anySoundOn = (sounds: SaleSounds): boolean => Object.values(sounds).some(Boolean);

function subscribe(onChange: () => void) {
  const events = [EVENT, A11Y_EVENT, "storage"];
  events.forEach((e) => window.addEventListener(e, onChange));
  return () => events.forEach((e) => window.removeEventListener(e, onChange));
}

/** Preferencias al día; null mientras carga en el servidor. */
export function useSaleSounds(): SaleSounds | null {
  // Texto como instantánea: useSyncExternalStore necesita un valor estable.
  const raw = useSyncExternalStore(subscribe, () => JSON.stringify(getSaleSounds()), () => "");
  return raw ? (JSON.parse(raw) as SaleSounds) : null;
}
