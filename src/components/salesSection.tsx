import { useMemo, useState } from 'react';
import FiltersPanel from './filtersPanel';
import Button from './button';
import { applyFilters, EMPTY_FILTERS } from '../helpers/listFilters';
import { activateOnEnterOrSpace } from '../helpers/keyboard';
import { useTranslation } from 'react-i18next';
import { useFormatters } from '../hooks/useFormatters';
import { useProductImages } from '../hooks/useProductImages';
import ProductImage from './productImage';
import PurchaseStatusProgress, { statusText } from './purchaseStatusProgress';
import EmptyState from './emptyState';
import { SkeletonList } from './ui';
import type { ClientPurchaseWithProduct } from '../hooks/useClientPurchases';

interface SalesSectionProps {
  purchases: ClientPurchaseWithProduct[];
  loading: boolean;
  error: string | null;
  /** Re-runs the fetch after a failure: a blocked panel always offers a way out. */
  onRetry: () => void;
  /** Opens the edit modal for one sale — the whole row is the control. */
  onOpenPurchase: (purchase: ClientPurchaseWithProduct) => void;
}

/**
 * "Mis ventas" — every client purchase across all products: the read-only
 * overview that answers "who still owes me?".
 *
 * Each row is a single button that opens the edit modal for that purchase, so a
 * customer can be reached without searching for their product first.
 */
export default function SalesSection({
  purchases,
  loading,
  error,
  onRetry,
  onOpenPurchase,
}: SalesSectionProps) {
  const { t } = useTranslation();
  // Dates and money both follow the language, so a switch re-renders them.
  const { formatCurrency, formatDate } = useFormatters();
  // Signed URLs for the product thumbnails on each row.
  const { getSignedUrl } = useProductImages();

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  // Bumped to remount the panel when the filters are cleared from outside it.
  const [panelKey, setPanelKey] = useState(0);

  // Pending first — the reason to open this list — then the newest-first order
  // the query returned (Array#sort is stable, so equal keys keep it). A chosen
  // alphabetical order replaces that.
  const sortedPurchases = useMemo(() => {
    const base = [...purchases].sort(
      (a, b) => Number(Boolean(a.is_fully_paid)) - Number(Boolean(b.is_fully_paid))
    );
    return applyFilters(base, filters, {
      date: (p) => p.created_at,
      price: (p) => (p.agreed_fees ?? 0) + (p.extra_charges_total ?? 0),
      names: {
        client: (p) => p.client_name ?? '',
        product: (p) => p.product?.name ?? '',
      },
    });
  }, [purchases, filters]);

  const renderList = () => {
    if (error) {
      // Page-level failure: a persistent banner, not a toast, with the retry in it.
      return (
        <div className="banner banner--danger" role="alert">
          <p>{error}</p>
          <button type="button" onClick={onRetry} className="btnSecondary">
            {t('common.retry')}
          </button>
        </div>
      );
    }

    // Only the first load shows a skeleton: a refresh keeps the rows that are
    // already on screen (the flag is shared with the per-product purchase fetch).
    // Waiting on grey boxes when real rows are visible would throw away work the
    // user can already read — the rule the primitives exist to enforce.
    if (loading && purchases.length === 0) {
      return <SkeletonList label={t('sales.loading')} />;
    }

    if (purchases.length === 0) {
      return <EmptyState art="sales" title={t('sales.emptyTitle')} body={t('sales.emptyBody')} />;
    }

    return (
      <>
        {sortedPurchases.length === 0 && (
          <EmptyState
            art="sales"
            title={t('filters.noResultsTitle')}
            body={t('filters.noResultsBody')}
            action={
              <Button variant="secondary" onClick={() => {
                setFilters(EMPTY_FILTERS);
                setPanelKey((k) => k + 1);
              }}
            >
                {t('filters.clear')}
              </Button>
            }
          />
        )}
      <ul className="salesList">
        {sortedPurchases.map((purchase) => {
          const isFullyPaid = Boolean(purchase.is_fully_paid);
          // A row inserted in this session has no joined product yet, so fall
          // back to its id rather than claiming the product was deleted.
          const productName =
            purchase.product?.name ||
            (purchase.product_id != null
              ? t('common.productNumber', { id: purchase.product_id })
              : t('common.productFallback'));

          const metaParts: string[] = [productName];
          if (purchase.client_phone_number) metaParts.push(purchase.client_phone_number);
          const date = formatDate(purchase.created_at);
          if (date) metaParts.push(date);

          // Fines are owed on top of the agreed fee, so the "of total" figure and
          // the progress bar measure against the fee plus any fines.
          const totalOwed = (purchase.agreed_fees ?? 0) + (purchase.extra_charges_total ?? 0);
          const progressPct = totalOwed
            ? Math.min(100, Math.round(((purchase.amount_paid_so_far || 0) / totalOwed) * 100))
            : 0;

          const shipping = statusText(purchase.status, t);

          return (
            <li key={purchase.id} className="salesListItem">
              <div
                className="saleRow saleRowWithImage"
                role="button"
                tabIndex={0}
                onClick={() => onOpenPurchase(purchase)}
                onKeyDown={activateOnEnterOrSpace}
                aria-haspopup="dialog"
                aria-label={[
                  t('sales.editAria', {
                    name: purchase.client_name || t('common.unnamedClient'),
                    paid: formatCurrency(purchase.amount_paid_so_far),
                    total: formatCurrency(totalOwed),
                    status: isFullyPaid ? t('purchases.paid') : t('purchases.pending'),
                  }),
                  shipping && t('purchases.packageStatus', { status: shipping }),
                ]
                  .filter(Boolean)
                  .join('. ')}
              >
                {purchase.product && (
                  <div className="saleMedia">
                    <ProductImage
                      product={purchase.product}
                      imageVersion={0}
                      getSignedUrl={getSignedUrl}
                      className="saleImage"
                    />
                  </div>
                )}

                <div className="saleBody">
                  <div className="saleMain">
                    <p className="saleClientName">
                      {purchase.client_name || t('common.unnamedClient')}
                    </p>
                    <p className="saleMeta">{metaParts.join(' · ')}</p>
                  </div>

                  <div className="saleSide">
                    <p className="saleMoney">
                      {formatCurrency(purchase.amount_paid_so_far)}
                      <span className="saleMoneyTotal">
                        {t('sales.paidOfTotal', { total: formatCurrency(totalOwed) })}
                      </span>
                    </p>
                    <span className={`badge ${isFullyPaid ? 'badge--success' : 'badge--warning'}`}>
                      {isFullyPaid ? t('purchases.paid') : t('purchases.pending')}
                    </span>
                  </div>

                  <div className="saleProgress" aria-hidden="true">
                    <div className="articleProgress">
                      <p className="progressTitle">
                        {t('customOrders.paymentProgress')}
                      </p>
                      <span className="purchaseProgressBar">
                        <span className="purchaseProgressFill" style={{ width: `${progressPct}%` }} />
                      </span>
                    </div>
                  </div>

                  <PurchaseStatusProgress status={purchase.status} variant="compact" />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      </>
    );
  };

  return (
    <>
      <FiltersPanel
        key={panelKey}
        value={filters}
        onChange={setFilters}
        dateLabel={t('filters.saleDate')}
        sortOptions={[
          { value: 'client:asc', label: t('filters.clientAsc') },
          { value: 'client:desc', label: t('filters.clientDesc') },
          { value: 'product:asc', label: t('filters.productAsc') },
          { value: 'product:desc', label: t('filters.productDesc') },
        ]}
        onRefresh={onRetry}
        refreshLabel={t('nav.refreshProductsAria')}
      />
      {renderList()}
    </>
  );
}
