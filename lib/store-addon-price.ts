// Precio de la Tienda Online (único complemento de pago).
// $14.900/mes, o $10.000/mes si la tienda también paga la facturación
// electrónica (user_profiles.has_fe_addon, la activa el superadmin).
// Sin dependencias de servidor: lo usan el cobro (create-payment) y la página
// de suscripción.

export const STORE_ADDON_PRICE = 14900;
export const STORE_ADDON_PRICE_WITH_FE = 10000;

/** Precio mensual de la Tienda Online para este perfil. */
export function storeAddonPrice(profile?: { has_fe_addon?: boolean | number | null } | null): number {
  const hasFe = profile?.has_fe_addon === true || profile?.has_fe_addon === 1;
  return hasFe ? STORE_ADDON_PRICE_WITH_FE : STORE_ADDON_PRICE;
}
