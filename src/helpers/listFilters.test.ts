import { describe, expect, it } from 'vitest';
import { applyFilters, countActiveFilters, EMPTY_FILTERS } from './listFilters';

const items = [
  { name: 'beto', date: '2026-01-10', price: 100 },
  { name: 'Álvaro', date: '2026-02-01', price: 300 },
  { name: 'carla', date: null, price: 200 },
];
const get = {
  date: (i: (typeof items)[number]) => i.date,
  price: (i: (typeof items)[number]) => i.price,
  names: { client: (i: (typeof items)[number]) => i.name },
};
const names = (f: Partial<typeof EMPTY_FILTERS>) =>
  applyFilters(items, { ...EMPTY_FILTERS, ...f }, get).map((i) => i.name);

describe('applyFilters', () => {
  it('keeps everything, in order, with no filters', () => {
    expect(names({})).toEqual(['beto', 'Álvaro', 'carla']);
    expect(countActiveFilters(EMPTY_FILTERS)).toBe(0);
  });

  it('applies an inclusive date range and drops undated rows', () => {
    expect(names({ dateFrom: '2026-01-10', dateTo: '2026-01-31' })).toEqual(['beto']);
  });

  it('applies inclusive price bounds', () => {
    expect(names({ priceMin: 200, priceMax: 300 })).toEqual(['Álvaro', 'carla']);
  });

  it('sorts by name both ways, ignoring case and accents', () => {
    expect(names({ sort: 'client:asc' })).toEqual(['Álvaro', 'beto', 'carla']);
    expect(names({ sort: 'client:desc' })).toEqual(['carla', 'beto', 'Álvaro']);
  });
});
