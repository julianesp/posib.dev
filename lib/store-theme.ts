import type { CSSProperties } from 'react';
import { findAccent } from './accent';

/**
 * Colores de la tienda online: los mismos del sistema que eligió el tendero
 * (ui_accent, lib/accent.ts). Si no ha elegido, el teal de posib.
 *
 * Antes la tienda tenía dos colores propios (store_primary_color y
 * store_secondary_color, por defecto azul y verde). Se reemplazaron para que
 * el tendero vea el mismo color en su sistema y en su tienda.
 */
export interface StoreTheme {
  /** Botones, precios, pestañas activas (texto blanco encima). */
  primary: string;
  /** Hover y realces (ofertas). */
  hover: string;
  /** Tinte suave para fondos. */
  light: string;
}

export function storeTheme(config?: { ui_accent?: string | null } | null): StoreTheme {
  const accent = findAccent(config?.ui_accent);
  return { primary: accent.light.brand, hover: accent.light.hover, light: accent.light.light };
}

/**
 * Variables CSS para el contenedor de la tienda: así bg-brand, text-brand,
 * ring-brand, bg-primary… de los componentes usan el color del tendero, aunque
 * en este navegador se haya guardado otro acento (p. ej. el de quien abre la
 * tienda desde su propio panel).
 */
export function storeThemeVars(theme: StoreTheme): CSSProperties {
  return {
    '--brand': theme.primary,
    '--brand-hover': theme.hover,
    '--brand-light': theme.light,
    '--primary': theme.primary,
    '--ring': theme.primary,
    // Resaltado de opciones (listas desplegables, menús).
    '--accent': theme.light,
  } as CSSProperties;
}
