import { categoryInitials } from '../category-initials';

describe('categoryInitials', () => {
  it('usa la primera letra y alarga solo cuando dos categorías empiezan igual', () => {
    expect(categoryInitials(['Abarrotes', 'Aseo', 'Bebidas', ' lácteos '])).toEqual(['Ab', 'As', 'B', 'L']);
  });
});
