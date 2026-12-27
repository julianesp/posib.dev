"use client";

/**
 * Pista del gesto para abrir el menú lateral en el celular (asa en el borde
 * izquierdo + animación del dedo al abrir la app). Viene encendida; el tendero
 * la puede apagar en Configuración → Menú lateral.
 *
 * Igual que los grupos del menú (lib/menu-groups.ts), la preferencia es POR
 * USUARIO y va en el `unsafeMetadata` de Clerk, así que vale en todos sus
 * dispositivos. Solo se guarda `false` cuando la apaga.
 */
import { useSyncExternalStore } from "react";
import { useUser } from "@clerk/nextjs";

export const SWIPE_HINT_META_KEY = "posibSwipeHint";

/** Encendida salvo que esté guardado exactamente `false`. */
export function parseSwipeHintEnabled(value: unknown): boolean {
  return value !== false;
}

// Último valor elegido en esta pestaña: el layout y Configuración se enteran al
// instante, sin esperar a que Clerk confirme.
let optimistic: { userId: string; enabled: boolean } | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const getOptimistic = () => optimistic;
const emit = () => listeners.forEach((listener) => listener());

/** Solo para las pruebas. */
export function resetSwipeHintForTests() {
  optimistic = null;
  emit();
}

export function useSwipeHintPreference() {
  const { user, isLoaded } = useUser();
  const current = useSyncExternalStore(subscribe, getOptimistic, () => null);

  const saved = user ? parseSwipeHintEnabled(user.unsafeMetadata?.[SWIPE_HINT_META_KEY]) : true;
  const enabled = current && user && current.userId === user.id ? current.enabled : saved;

  /** Enciende o apaga la pista. Devuelve false si no se pudo guardar en la cuenta. */
  const setEnabled = async (next: boolean): Promise<boolean> => {
    if (!user) return false;
    optimistic = { userId: user.id, enabled: next };
    emit();
    try {
      await user.update({
        unsafeMetadata: { ...user.unsafeMetadata, [SWIPE_HINT_META_KEY]: next },
      });
      return true;
    } catch (error) {
      console.warn("[swipe-hint] No se pudo guardar la preferencia en Clerk:", error);
      optimistic = null;
      emit();
      return false;
    }
  };

  return { enabled, isLoaded, setEnabled };
}
