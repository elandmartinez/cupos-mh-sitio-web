/** Client-side date / price / name filtering for the admin lists. Pure. */

export interface ListFilters {
  /** ISO `YYYY-MM-DD`, or `''` for no bound. Both ends are inclusive. */
  dateFrom: string;
  dateTo: string;
  priceMin: number | null;
  priceMax: number | null;
  /** `''` keeps the list's own order; otherwise `<sortKey>:asc|desc`. */
  sort: string;
}

export const EMPTY_FILTERS: ListFilters = {
  dateFrom: '',
  dateTo: '',
  priceMin: null,
  priceMax: null,
  sort: '',
};

export interface FilterAccessors<T> {
  date: (item: T) => string | null | undefined;
  price: (item: T) => number;
  /** One text getter per sort key offered to the user. */
  names: Record<string, (item: T) => string>;
}

/** A `date` column as is; a timestamp as its local calendar day. */
function toDay(value: string | null | undefined): string {
  if (!value) return '';
  if (value.length === 10) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function countActiveFilters(f: ListFilters): number {
  return [f.dateFrom || f.dateTo, f.priceMin !== null || f.priceMax !== null, f.sort].filter(
    Boolean
  ).length;
}

export function applyFilters<T>(items: T[], f: ListFilters, get: FilterAccessors<T>): T[] {
  const result = items.filter((item) => {
    if (f.dateFrom || f.dateTo) {
      const day = toDay(get.date(item));
      // An undated row cannot be inside a range.
      if (!day) return false;
      if (f.dateFrom && day < f.dateFrom) return false;
      if (f.dateTo && day > f.dateTo) return false;
    }
    const price = get.price(item);
    if (f.priceMin !== null && price < f.priceMin) return false;
    if (f.priceMax !== null && price > f.priceMax) return false;
    return true;
  });

  const [key, direction] = f.sort.split(':');
  const name = get.names[key];
  if (!name) return result;
  const sign = direction === 'desc' ? -1 : 1;
  return result.sort(
    (a, b) => sign * name(a).localeCompare(name(b), undefined, { sensitivity: 'base' })
  );
}
