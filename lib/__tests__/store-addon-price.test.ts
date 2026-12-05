import { storeAddonPrice } from '../store-addon-price';

describe('precio de la Tienda Online', () => {
  it('$14.900 normal; $10.000 solo si paga facturación electrónica', () => {
    expect(storeAddonPrice({ has_fe_addon: false })).toBe(14900);
    expect(storeAddonPrice({ has_fe_addon: 0 })).toBe(14900);
    expect(storeAddonPrice(null)).toBe(14900);
    expect(storeAddonPrice({ has_fe_addon: true })).toBe(10000);
    expect(storeAddonPrice({ has_fe_addon: 1 })).toBe(10000);
  });
});
