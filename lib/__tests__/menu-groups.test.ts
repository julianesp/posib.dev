import { parseHiddenMenuGroups } from '../menu-groups';

describe('parseHiddenMenuGroups', () => {
  it('lee los grupos guardados', () => {
    expect(parseHiddenMenuGroups(['team', 'online'])).toEqual(['online', 'team']);
    expect(parseHiddenMenuGroups(['online'])).toEqual(['online']);
  });

  it('ignora lo que no es un grupo conocido o no es una lista', () => {
    expect(parseHiddenMenuGroups(['online', 'otro', 3, null])).toEqual(['online']);
    expect(parseHiddenMenuGroups(undefined)).toEqual([]);
    expect(parseHiddenMenuGroups('online')).toEqual([]);
    expect(parseHiddenMenuGroups({ online: true })).toEqual([]);
  });
});
