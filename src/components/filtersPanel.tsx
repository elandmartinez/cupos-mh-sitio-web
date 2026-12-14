import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useCollapsiblePanel } from '../hooks/useCollapsiblePanel';
import { countActiveFilters, EMPTY_FILTERS, type ListFilters } from '../helpers/listFilters';
import Button from './button';
import { DateInput, FieldError } from './ui';

interface FiltersPanelProps {
  value: ListFilters;
  onChange: (next: ListFilters) => void;
  /** What the date range refers to, e.g. "Fecha de venta". */
  dateLabel: string;
  /** Sort choices; each `value` is `<sortKey>:asc|desc` (see `applyFilters`). */
  sortOptions: { value: string; label: string }[];
  /** Reloads the filtered list; its button sits at the far end of the bar. */
  onRefresh: () => void;
  refreshLabel: string;
  /**
   * A list-specific field shown first in the section. It counts towards the
   * badge while `active`, and "Limpiar filtros" resets it through `onClear`.
   */
  extra?: { field: ReactNode; active: boolean; onClear: () => void };
}

/**
 * The "Filtros" button and the section it discloses: date range, price range and
 * alphabetical order. A disclosure (`aria-expanded` / `aria-controls`) that
 * rests `hidden`; the button shows how many filters are applied.
 */
export default function FiltersPanel({
  value,
  onChange,
  dateLabel,
  sortOptions,
  onRefresh,
  refreshLabel,
  extra,
}: FiltersPanelProps) {
  const { t } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  // `DateInput` keeps its own text, so clearing has to remount it.
  const [resetKey, setResetKey] = useState(0);
  const { ref, hidden } = useCollapsiblePanel(open);
  const active = countActiveFilters(value) + (extra?.active ? 1 : 0);

  const set = (patch: Partial<ListFilters>) => onChange({ ...value, ...patch });
  const toPrice = (raw: string) => (raw === '' ? null : Number(raw));

  const badDates = Boolean(value.dateFrom && value.dateTo && value.dateFrom > value.dateTo);
  const badPrices =
    value.priceMin !== null && value.priceMax !== null && value.priceMin > value.priceMax;

  return (
    <div className="filters">
      <div className="filtersBar">
        <Button
          variant="secondary"
          icon={<SlidersHorizontal size={16} aria-hidden="true" />}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
        >
          {t('filters.button')}
          {active > 0 && (
            <span className="badge badge--primary">{t('filters.active', { count: active })}</span>
          )}
        </Button>
        <Button
          variant="icon"
          className="btnRefresh"
          aria-label={refreshLabel}
          title={t('nav.refresh')}
          onClick={onRefresh}
        >
          <RefreshCw size={20} aria-hidden="true" />
        </Button>
      </div>

      <div id={id} ref={ref} hidden={hidden}>
        <div className="filtersPanel">
          {extra?.field}
          <fieldset className="filtersGroup">
            <legend className="label">{dateLabel}</legend>
            <div className="fieldGroup">
              <label className="label" htmlFor={`${id}-from`}>
                {t('filters.from')}
              </label>
              <DateInput
                key={`from-${resetKey}`}
                id={`${id}-from`}
                className="input"
                value={value.dateFrom}
                onChange={(dateFrom) => set({ dateFrom })}
                invalid={badDates}
              />
            </div>
            <div className="fieldGroup">
              <label className="label" htmlFor={`${id}-to`}>
                {t('filters.to')}
              </label>
              <DateInput
                key={`to-${resetKey}`}
                id={`${id}-to`}
                className="input"
                value={value.dateTo}
                onChange={(dateTo) => set({ dateTo })}
                invalid={badDates}
              />
            </div>
            {badDates && <FieldError id={`${id}-dateError`} message={t('filters.dateError')} />}
          </fieldset>

          <fieldset className="filtersGroup">
            <legend className="label">{t('filters.price')}</legend>
            {(['priceMin', 'priceMax'] as const).map((field) => (
              <div className="fieldGroup" key={field}>
                <label className="label" htmlFor={`${id}-${field}`}>
                  {t(field === 'priceMin' ? 'filters.min' : 'filters.max')}
                </label>
                <input
                  id={`${id}-${field}`}
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={value[field] ?? ''}
                  onChange={(e) => set({ [field]: toPrice(e.target.value) })}
                  aria-invalid={badPrices ? true : undefined}
                />
              </div>
            ))}
            {badPrices && <FieldError id={`${id}-priceError`} message={t('filters.priceError')} />}
          </fieldset>

          <div className="fieldGroup">
            <label className="label" htmlFor={`${id}-sort`}>
              {t('filters.sort')}
            </label>
            <select
              id={`${id}-sort`}
              className="input"
              value={value.sort}
              onChange={(e) => set({ sort: e.target.value })}
            >
              <option value="">{t('filters.sortDefault')}</option>
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <Button
            variant="ghost"
            disabled={active === 0}
            onClick={() => {
              onChange(EMPTY_FILTERS);
              extra?.onClear();
              setResetKey((k) => k + 1);
            }}
          >
            {t('filters.clear')}
          </Button>
        </div>
      </div>
    </div>
  );
}
