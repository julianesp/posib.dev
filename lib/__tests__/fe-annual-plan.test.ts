import { FE_ANNUAL_PLAN_ID, FE_ANNUAL_PRICE, isFeAnnualPlan } from '../fe-annual-plan';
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
});
