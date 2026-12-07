/**
 * Ayuda "Registrar productos" (components/dashboard/first-products-help.tsx):
 * sale una vez por sesión del navegador mientras la tienda no tenga productos.
 * La presentación de bienvenida no sale en la misma sesión para no encimar avisos.
 */

const SESSION_KEY = "posib:primeros-productos-vista";

export function wasFirstProductsHelpShown(): boolean {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function markFirstProductsHelpShown() {
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    /* sin almacenamiento: puede volver a salir al recargar */
  }
}
