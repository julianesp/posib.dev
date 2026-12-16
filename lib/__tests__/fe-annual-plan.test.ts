import { FE_ANNUAL_PLAN_ID, FE_ANNUAL_PRICE, isFeAnnualPlan, isFeVerificationPending } from '../fe-annual-plan';
import { kindOfPlan } from '../epayco-activation';

describe('plan anual con facturación electrónica', () => {
  it('se cobra el año completo de una vez', () => {
    expect(FE_ANNUAL_PRICE).toBe(469900);
  });

  it('el webhook lo aplica como plan anual, no como mensual', () => {
    expect(kindOfPlan(FE_ANNUAL_PLAN_ID)).toBe('plan_fe_annual');
    expect(kindOfPlan('plan-abarrotes-monthly')).toBe('plan');
  });

  it('reconoce el perfil que tiene el plan anual', () => {
    expect(isFeAnnualPlan({ plan_id: 'plan-fe-annual' })).toBe(true);
    expect(isFeAnnualPlan({ plan_id: 'plan-abarrotes-monthly' })).toBe(false);
    expect(isFeAnnualPlan(null)).toBe(false);
  });

  it('la facturación electrónica queda pendiente hasta verificar documentos', () => {
    expect(isFeVerificationPending({ plan_id: 'plan-fe-annual', has_fe_addon: false })).toBe(true);
    expect(isFeVerificationPending({ plan_id: 'plan-fe-annual', has_fe_addon: 0 })).toBe(true);
    expect(isFeVerificationPending({ plan_id: 'plan-fe-annual', has_fe_addon: true })).toBe(false);
    expect(isFeVerificationPending({ plan_id: 'plan-fe-annual', has_fe_addon: 1 })).toBe(false);
    expect(isFeVerificationPending({ plan_id: 'plan-abarrotes-monthly', has_fe_addon: false })).toBe(false);
  });
});
