// Plan anual con facturación electrónica DIAN.
// La tienda que elige facturación electrónica paga los 12 meses de una sola vez:
// así posib asegura el año completo de uso (el certificado de firma digital y la
// habilitación ante la DIAN se pagan por año). Al pagarlo, el Worker
// (apply-payment, kind 'plan_fe_annual') activa el plan por 12 meses. La
// facturación electrónica NO se activa sola: queda pendiente hasta que se
// verifican los documentos de la tienda y el superadmin enciende has_fe_addon.
// Sin dependencias de servidor: lo usan el cobro, el webhook, la página de
// suscripción, el panel de usuarios y la landing.

export const FE_ANNUAL_PLAN_ID = 'plan-fe-annual';

/** Precio del año completo en COP, pago único. */
export const FE_ANNUAL_PRICE = 469900;

/** Lo que equivale al mes, solo para mostrar (redondeado hacia arriba). */
export const FE_ANNUAL_MONTHLY_EQUIVALENT = Math.ceil(FE_ANNUAL_PRICE / 12 / 100) * 100;

/** Texto único para avisar que la activación no es automática. */
export const FE_VERIFICATION_NOTICE =
  'La facturación electrónica no se activa automáticamente: después del pago verificamos tus documentos y la activamos cuando estén en regla.';

/** ¿El perfil tiene hoy el plan anual con facturación electrónica? */
export function isFeAnnualPlan(profile?: { plan_id?: string | null } | null): boolean {
  return profile?.plan_id === FE_ANNUAL_PLAN_ID;
}

/** Pagó el plan anual, pero la facturación electrónica aún espera la verificación de documentos. */
export function isFeVerificationPending(
  profile?: { plan_id?: string | null; has_fe_addon?: boolean | number | null } | null,
): boolean {
  const hasFe = profile?.has_fe_addon === true || profile?.has_fe_addon === 1;
  return isFeAnnualPlan(profile) && !hasFe;
}
