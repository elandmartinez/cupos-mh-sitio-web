import { Plus } from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { activateOnEnterOrSpace } from '../helpers/keyboard';
import { useTranslation } from 'react-i18next';
import { useCustomArticlesOrders, ORDERS_PAGE_SIZE } from '../hooks/useCustomArticlesOrders';
import { useProfiles, type Profile } from '../hooks/useProfiles';
import { usePresent } from '../hooks/usePresent';
import { useFormatters } from '../hooks/useFormatters';
import CollapsibleSection from './collapsibleSection';
import EmptyState from './emptyState';
import FiltersPanel from './filtersPanel';
import { applyFilters, EMPTY_FILTERS } from '../helpers/listFilters';
import Button from './button';
import { SkeletonList, SkeletonCard, Pagination } from './ui';
import { useCustomArticleImages } from '../hooks/useCustomArticleImages';
import CustomArticleImage from './customArticleImage';
import type { CustomArticleOrderWithTrack } from '../hooks/useCustomArticlesOrders';

// The create/edit modal (order + payments) is only reachable after a tap, so it
// is split out of the section's first-load chunk.
const CustomArticleOrderModal = lazy(() => import('./customArticleOrderModal'));
// The read-only detail a card opens first, with the edit form reached from it.
const CustomArticleDetailModal = lazy(() => import('./customArticleDetailModal'));

/** A profile's human label for the filter and the card: name → email → id prefix. */
function profileLabel(profile: Profile | undefined): string {
  if (!profile) return '';
  return profile.name || profile.email || profile.id.slice(0, 8);
}

/**
 * The admin's "Pedidos personalizados" section: the list of custom article
 * orders plus the create/edit modal. Self-contained — it owns the
 * `useCustomArticlesOrders` and `useProfiles` hooks and renders its own
 * collapsible section and its dialog as siblings (so the dialog is never hidden
 * by the section folding).
 */
export default function CustomArticlesSection() {
  const { t } = useTranslation();
  const { formatCurrency, formatDate } = useFormatters();
  const {
    orders,
    loading,
    error,
    fetchOrders,
    addOrder,
    updateOrder,
    deleteOrder,
  } = useCustomArticlesOrders();
  const { profiles, fetchProfiles } = useProfiles();
  const { getSignedUrl } = useCustomArticleImages();

  // Bumped after any image upload/delete (via the modal) so the cards re-fetch
  // their thumbnails.
  const [imageVersion, setImageVersion] = useState(0);

  // `null` means "create"; an order means "edit" (see `usePresent`).
  const orderDialog = usePresent<CustomArticleOrderWithTrack | null>();

  // Tapping a card opens the read-only detail; the edit form opens on top of it.
  const detailDialog = usePresent<CustomArticleOrderWithTrack>();

  // Filter the list by client (`all` = every order).
  const [clientFilter, setClientFilter] = useState<string>('all');

  // Local pagination over the fully-filtered (client + search) array.
  const [page, setPage] = useState(0);
  const pageSize = ORDERS_PAGE_SIZE;

  // The search box's local text, applied client-side to the full order list.
  const [searchInput, setSearchInput] = useState('');

  const [filters, setFilters] = useState(EMPTY_FILTERS);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    fetchProfiles();
  }, [fetchProfiles]);

  // profile_id -> Profile, for stamping each card with its owner.
  const profileById = useMemo(() => {
    const map = new Map<string, Profile>();
    for (const profile of profiles) map.set(profile.id, profile);
    return map;
  }, [profiles]);

  const filteredOrders = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    const matches = orders.filter((order) => {
      if (clientFilter !== 'all' && order.profile_id !== clientFilter) return false;
      if (q && !(order.name || '').toLowerCase().includes(q)) return false;
      return true;
    });
    return applyFilters(matches, filters, {
      date: (order) => order.date_to_deliver,
      price: (order) =>
        (order.track?.agreed_fees ?? 0) + (order.track?.extra_charges_total ?? 0),
      names: { name: (order) => order.name ?? '' },
    });
  }, [orders, clientFilter, searchInput, filters]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const pageOrders = filteredOrders.slice(currentPage * pageSize, currentPage * pageSize + pageSize);

  const clientOptions = useMemo(
    () =>
      [...profiles].sort((a, b) =>
        (a.name || a.email || '').localeCompare(b.name || b.email || '')
      ),
    [profiles]
  );

  // Commit a search keystroke to the local input (and jump back to page 0).
  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchInput(value);
    setPage(0);
  };

  const meta = loading ? undefined : t('customOrders.count', { count: filteredOrders.length });

  // Closing the modal is the signal that an image may have changed — re-fetch
  // the thumbnails.
  const handleCloseModal = () => {
    orderDialog.close();
    setImageVersion((v) => v + 1);
  };

  // A successful save closes the edit form *and* the detail modal behind it, so
  // the operator is left on the list they were viewing (not stranded one dialog
  // deep). Bumps the image version too, since the save may have changed images.
  const handleOrderSaved = () => {
    orderDialog.close();
    detailDialog.close();
    setImageVersion((v) => v + 1);
  };

  // Open the read-only detail (its money lives directly on the order's track).
  const openDetail = (order: CustomArticleOrderWithTrack) => {
    detailDialog.open(order);
  };

  // The detail reads the live list instead of its own snapshot, so an edit saved
  // from inside it is visible the moment the form closes. If its order is
  // deleted (from the edit modal), it closes too rather than show a ghost.
  const detailOrderId = detailDialog.value?.id ?? null;
  const detailOrder =
    detailOrderId == null
      ? null
      : orders.find((order) => order.id === detailOrderId) ?? detailDialog.value;

  useEffect(() => {
    if (
      detailDialog.isPresent &&
      detailOrderId != null &&
      !orders.some((o) => o.id === detailOrderId)
    ) {
      detailDialog.close();
    }
    // `detailDialog` is a per-render object from `usePresent`; depend on its
    // stable members instead so this only fires when the list actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, detailOrderId]);

  return (
    <>
      <CollapsibleSection title={t('customOrders.sectionTitle')} meta={meta}>
        <FiltersPanel
          value={filters}
          onChange={(next) => {
            setFilters(next);
            setPage(0);
          }}
          dateLabel={t('customOrders.dateToDeliver')}
          sortOptions={[
            { value: 'name:asc', label: t('filters.nameAsc') },
            { value: 'name:desc', label: t('filters.nameDesc') },
          ]}
          onRefresh={() => {
            fetchOrders();
            fetchProfiles();
          }}
          refreshLabel={t('nav.refreshOrdersAria')}
          extra={{
            active: clientFilter !== 'all',
            onClear: () => {
              setClientFilter('all');
              setPage(0);
            },
            field: (
              <div className="fieldGroup">
                <label className="label" htmlFor="customOrderClientFilter">
                  {t('customOrders.filterClient')}
                </label>
                <select
                  id="customOrderClientFilter"
                  className="input"
                  value={clientFilter}
                  onChange={(e) => {
                    setClientFilter(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="all">{t('customOrders.filterAllClients')}</option>
                  {clientOptions.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profileLabel(profile)}
                    </option>
                  ))}
                </select>
              </div>
            ),
          }}
        />
        {loading && orders.length === 0 ? (
          <SkeletonList label={t('customOrders.loading')} />
        ) : orders.length === 0 ? (
          <EmptyState
            art="sales"
            title={t('customOrders.emptyTitle')}
            body={t('customOrders.emptyBody')}
            action={
              <Button variant="primary" icon={<Plus size={16} aria-hidden="true" />} onClick={() => orderDialog.open(null)} aria-haspopup="dialog">
                {t('customOrders.new')}
              </Button>
            }
          />
        ) : (
          <>
            <div className="filterRow">
              <div className="fieldGroup searchField">
                <label className="label" htmlFor="customOrderSearch">
                  {t('customOrders.searchLabel')}
                </label>
                <input
                  id="customOrderSearch"
                  className="input"
                  type="search"
                  placeholder={t('customOrders.searchPlaceholder')}
                  value={searchInput}
                  onChange={handleSearchChange}
                />
              </div>
              <Button variant="primary" icon={<Plus size={16} aria-hidden="true" />} onClick={() => orderDialog.open(null)} aria-haspopup="dialog">
                {t('customOrders.new')}
              </Button>
            </div>
            <p className="customOrderCount">
              {t('customOrders.count', { count: filteredOrders.length })}
            </p>
            {filteredOrders.length === 0 && (
              <EmptyState
                art="sales"
                title={t('filters.noResultsTitle')}
                body={t('filters.noResultsBody')}
              />
            )}
            <div className="articlesGrid">
              {pageOrders.map((order) => {
                const track = order.track;
                const isFullyPaid = Boolean(track?.is_fully_paid);
                const totalOwed = (track?.agreed_fees ?? 0) + (track?.extra_charges_total ?? 0);
                const progressPct = totalOwed
                  ? Math.min(100, Math.round(((track?.amount_paid_so_far ?? 0) / totalOwed) * 100))
                  : 0;
                const creationPct = Math.max(0, Math.min(100, order.creation_progress ?? 0));
                const metaParts: string[] = [];
                if (order.date_to_deliver) {
                  const date = formatDate(order.date_to_deliver);
                  if (date) metaParts.push(date);
                }
                const owner = order.profile_id ? profileById.get(order.profile_id) : undefined;
                return (
                  <article
                    key={order.id}
                    className="card articleCard"
                    role="button"
                    tabIndex={0}
                    onClick={() => openDetail(order)}
                    onKeyDown={activateOnEnterOrSpace}
                    aria-haspopup="dialog"
                  >
                    <div className="articleCardMedia">
                      <CustomArticleImage
                        order={order}
                        imageVersion={imageVersion}
                        getSignedUrl={getSignedUrl}
                        className="articleCardImage"
                      />
                    </div>
                    <div className="articleCardBody">
                      <div className="articleHeader">
                        <p className="articleName">{order.name || t('common.notAvailable')}</p>
                        <span className={`badge ${isFullyPaid ? 'badge--success' : 'badge--warning'}`}>
                          {isFullyPaid ? t('purchases.paid') : t('purchases.pending')}
                        </span>
                      </div>
                      {owner && <p className="articleOwner">{profileLabel(owner)}</p>}
                      {metaParts.length > 0 && (
                        <p className="articleMeta">{metaParts.join(' · ')}</p>
                      )}
                      {order.description && (
                        <p className="articleDescription">{order.description}</p>
                      )}
                      <div className="articleProgress">
                        <p className="progressTitle">
                          {order.creation_progress != null
                            ? t('customOrders.madeSummary', { percent: creationPct })
                            : t('customOrders.orderProgress')}
                        </p>
                        <span className="purchaseProgressBar" aria-hidden="true">
                          <span
                            className="purchaseProgressFill"
                            style={{ width: `${creationPct}%` }}
                          />
                        </span>
                      </div>
                      <div className="articleFooter">
                        <div className="articleProgress">
                          <p className="progressTitle">{t('customOrders.paymentProgress')}</p>
                          <span className="purchaseProgressBar" aria-hidden="true">
                            <span
                              className="purchaseProgressFill"
                              style={{ width: `${progressPct}%` }}
                            />
                          </span>
                        </div>
                        <p className="saleMoney">
                          {formatCurrency(track?.amount_paid_so_far)}
                          <span className="saleMoneyTotal">
                            {t('sales.paidOfTotal', { total: formatCurrency(totalOwed) })}
                          </span>
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            <Pagination
              page={currentPage}
              totalPages={totalPages}
              onPageChange={setPage}
            />
          </>
        )}
      </CollapsibleSection>

      {error && (
        <div className="banner banner--danger dashboardBanner" role="alert">
          <p>{error}</p>
          <button type="button" onClick={fetchOrders} className="btnSecondary">
            {t('common.retry')}
          </button>
        </div>
      )}

      {/* The detail dialog is rendered before the edit form its own "edit" button
          opens, so the form comes later in the document and is the one answering
          Escape and Tab — the same nesting the product detail uses. */}
      {detailOrder && (
        <Suspense fallback={<SkeletonCard />}>
          <CustomArticleDetailModal
            order={detailOrder}
            imageVersion={imageVersion}
            getSignedUrl={getSignedUrl}
            onClose={detailDialog.close}
            closing={detailDialog.isClosing}
            onEdit={(order) => orderDialog.open(order)}
          />
        </Suspense>
      )}

      {orderDialog.isPresent && (
        <Suspense fallback={<SkeletonCard />}>
          <CustomArticleOrderModal
            order={orderDialog.value}
            profiles={profiles}
            onClose={handleCloseModal}
            onSaved={handleOrderSaved}
            closing={orderDialog.isClosing}
            addOrder={addOrder}
            updateOrder={updateOrder}
            deleteOrder={deleteOrder}
          />
        </Suspense>
      )}
    </>
  );
}
