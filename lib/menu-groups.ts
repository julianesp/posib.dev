"use client";

/**
 * Grupos plegables del menú lateral que el dueño puede ocultar o volver a mostrar
 * ("Vende más" y "Mis empleados").
 *
 * La preferencia es POR USUARIO y se guarda en el `unsafeMetadata` de Clerk (lo
 * puede escribir el propio usuario desde el navegador, sin pasar por el Worker),
 * así que vale en todos sus dispositivos. Es solo de presentación: ocultar un
 * grupo no quita ningún permiso ni bloquea las páginas (el Worker sigue
 * revisando todo); las páginas siguen abriendo por su dirección.
 */
import { useSyncExternalStore } from "react";
import { useUser } from "@clerk/nextjs";

export const MENU_GROUP_KEYS = ["online", "team"] as const;
export type MenuGroupKey = (typeof MENU_GROUP_KEYS)[number];

export const HIDDEN_MENU_GROUPS_META_KEY = "posibHiddenMenuGroups";

/** Lee la lista guardada, ignorando lo que no sea un grupo conocido. */
export function parseHiddenMenuGroups(value: unknown): MenuGroupKey[] {
  if (!Array.isArray(value)) return [];
  return MENU_GROUP_KEYS.filter((key) => value.includes(key));
}

// Último valor elegido en esta pestaña: el menú y Configuración se enteran al
// instante, sin esperar a que Clerk confirme.
let optimistic: { userId: string; hidden: MenuGroupKey[] } | null = null;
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
export function resetHiddenMenuGroupsForTests() {
  optimistic = null;
  emit();
}

export function useHiddenMenuGroups() {
  const { user, isLoaded } = useUser();
  const current = useSyncExternalStore(subscribe, getOptimistic, () => null);

  const saved = user ? parseHiddenMenuGroups(user.unsafeMetadata?.[HIDDEN_MENU_GROUPS_META_KEY]) : [];
  const hidden = current && user && current.userId === user.id ? current.hidden : saved;

  /** Oculta o muestra un grupo. Devuelve false si no se pudo guardar en la cuenta. */
  const setGroupHidden = async (key: MenuGroupKey, hide: boolean): Promise<boolean> => {
    if (!user) return false;
    const next = hide
      ? MENU_GROUP_KEYS.filter((k) => k === key || hidden.includes(k))
      : hidden.filter((k) => k !== key);
    optimistic = { userId: user.id, hidden: next };
    emit();
    try {
      await user.update({
        unsafeMetadata: { ...user.unsafeMetadata, [HIDDEN_MENU_GROUPS_META_KEY]: next },
      });
      return true;
    } catch (error) {
      console.warn("[menu-groups] No se pudo guardar la preferencia en Clerk:", error);
      optimistic = null; // vuelve a lo que de verdad está guardado
      emit();
      return false;
    }
  };

  return { hidden, isLoaded, setGroupHidden };
}
