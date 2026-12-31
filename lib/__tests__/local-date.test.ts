import { localDateString } from '../local-date';

describe('localDateString', () => {
  it('usa la fecha del reloj del equipo', () => {
    expect(localDateString(new Date(2026, 11, 31, 21, 30))).toBe('2026-12-31');
    expect(localDateString(new Date(2027, 0, 5, 0, 1))).toBe('2027-01-05');
  });
});
