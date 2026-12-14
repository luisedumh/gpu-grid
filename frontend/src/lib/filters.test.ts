import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, filtersToQuery, hasFilters } from './filters.ts';

describe('filters of the job lists', () => {
  it('only sends what has been chosen, plus the order, the page and its size', () => {
    const query = filtersToQuery({ ...EMPTY_FILTERS, q: '  matrix ', status: 'errors' }, 25);

    expect(Object.fromEntries(query)).toEqual({
      q: 'matrix',
      status: 'errors',
      sort: 'newest',
      page: '1',
      limit: '25',
    });
  });

  it('turns the days of the date boxes into moments, including the whole last day', () => {
    const query = filtersToQuery({ ...EMPTY_FILTERS, from: '2026-12-01', to: '2026-12-31' }, 25);

    // Midnight in the browser's time zone, at the start of the first day...
    expect(query.get('from')).toBe(new Date(2026, 11, 1).toISOString());
    // ...and at the end of the last one (the start of the next day, across the year)
    expect(query.get('to')).toBe(new Date(2027, 0, 1).toISOString());
  });

  it('sends the machine and the type when they are chosen', () => {
    const query = filtersToQuery({ ...EMPTY_FILTERS, agent: 'lab-pc', kind: 'DOCKER' }, 20);

    expect(query.get('agent')).toBe('lab-pc');
    expect(query.get('kind')).toBe('DOCKER');
  });

  it('knows when the list is narrowed: the order and the page do not count', () => {
    expect(hasFilters(EMPTY_FILTERS)).toBe(false);
    expect(hasFilters({ ...EMPTY_FILTERS, sort: 'oldest', page: 3 })).toBe(false);
    expect(hasFilters({ ...EMPTY_FILTERS, q: '   ' })).toBe(false);
    expect(hasFilters({ ...EMPTY_FILTERS, from: '2026-12-01' })).toBe(true);
    expect(hasFilters({ ...EMPTY_FILTERS, agent: 'lab-pc' })).toBe(true);
  });
});
