import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { activateOnEnterOrSpace } from '../helpers/keyboard';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/authContext';
import { useClientPurchases } from '../hooks/useClientPurchases';
import { useCustomArticlesOrders } from '../hooks/useCustomArticlesOrders';
import { useCustomArticleImages } from '../hooks/useCustomArticleImages';
import { usePurchasePayments } from '../hooks/usePurchasePayments';
import { usePresent } from '../hooks/usePresent';
import { useFormatters } from '../hooks/useFormatters';
import { useProductImages } from '../hooks/useProductImages';
import CollapsibleSection from './collapsibleSection';
import CustomArticleImage from './customArticleImage';
import ProductImage from './productImage';
import PurchaseStatusProgress, { statusText } from './purchaseStatusProgress';
import EmptyState from './emptyState';
import Modal from './modal';
import Button from './button';
import SuggestedProductsCarousel from './suggestedProductsCarousel';
import { LanguageSwitch, SkeletonList } from './ui';
import monsterHighLogo from '../../public/monster-high-logo-192.webp';
import type { ClientPurchaseWithProduct } from '../hooks/useClientPurchases';
import type { CustomArticleOrderWithTrack } from '../hooks/useCustomArticlesOrders';

/** A purchase's "of total" figure and progress %, shared by the list and the detail. */
function purchaseTotals(purchase: { agreed_fees: number | null; extra_charges_total: number | null; amount_paid_so_far: number | null }) {
  const totalOwed = (purchase.agreed_fees ?? 0) + (purchase.extra_charges_total ?? 0);
  const progressPct = totalOwed
    ? Math.min(100, Math.round(((purchase.amount_paid_so_far ?? 0) / totalOwed) * 100))
    : 0;
  return { totalOwed, progressPct };
}

/**
 * The customer's read-only panel. RLS already scopes every query to the signed-in
 * user's own rows, so this screen only renders — there are no create/edit/delete
 * controls anywhere. It shows the two things a customer owns: their product
 * purchases and their custom article orders, each with payment progress, and a
 * read-only detail of the money.
 */
export default function CustomerDashboard() {
  const { t } = useTranslation();
  const { formatCurrency, formatDate } = useFormatters();
  const { user, signOut } = useAuth();

  const {
    allPurchases,
    loading: purchasesLoading,
    error: purchasesError,
    fetchAllPurchases,
  } = useClientPurchases();
  const {
    paymentsByPurchase,
    extraFeesByPurchase,
    fetchPaymentsForPurchase,
    fetchExtraFeesForPurchase,
  } = usePurchasePayments();
  const {
    orders,
    loading: ordersLoading,
    error: ordersError,
    fetchOrders,
  } = useCustomArticlesOrders();

  const purchaseDetailDialog = usePresent<ClientPurchaseWithProduct>();
  const orderDetailDialog = usePresent<CustomArticleOrderWithTrack>();

  const [imageVersion, setImageVersion] = useState(0);
  const [hasSuggestions, setHasSuggestions] = useState(false);
  const { getSignedUrl } = useCustomArticleImages();
  // Product-image signed URLs (distinct from the custom-article hook above).
  const { getSignedUrl: getProductImageSignedUrl } = useProductImages();

  useEffect(() => {
    fetchAllPurchases();
    fetchOrders();
  }, [fetchAllPurchases, fetchOrders]);

  const openPurchase = (purchase: ClientPurchaseWithProduct) => {
    fetchPaymentsForPurchase(purchase.id);
    fetchExtraFeesForPurchase(purchase.id);
    purchaseDetailDialog.open(purchase);
  };

  const openOrder = (order: CustomArticleOrderWithTrack) => {
    orderDetailDialog.open(order);
  };

  const purchaseDetail = purchaseDetailDialog.value;
  const orderDetail = orderDetailDialog.value;

  const purchasePayments = purchaseDetail ? (paymentsByPurchase[purchaseDetail.id] || []) : [];
  const purchaseExtraFees = purchaseDetail ? (extraFeesByPurchase[purchaseDetail.id] || []) : [];
  const orderTrack = orderDetail?.track ?? null;
  const creationPct = orderDetail
    ? Math.max(0, Math.min(100, orderDetail.creation_progress ?? 0))
    : 0;

  const purchasesMeta = purchasesLoading
    ? undefined
    : t('customer.purchasesCount', { count: allPurchases.length });
  const ordersMeta = ordersLoading ? undefined : t('customer.ordersCount', { count: orders.length });

  const handleRefresh = () => {
    fetchAllPurchases();
    fetchOrders();
  };

  return (
    <div className="pageContainer">
      <header className="topBar">
        <img
          src={monsterHighLogo.src}
          alt="Monster High"
          className="topBarLogo"
          width="192"
          height="192"
        />
        <span className="userEmail" title={user?.email ?? undefined}>
          {user?.email}
        </span>
        <LanguageSwitch />
        <button type="button" onClick={signOut} className="btnGhost">
          {t('nav.signOut')}
        </button>
      </header>

      <main className="mainContent">
        <div className="pageHeader">
          <div className="pageHeaderText">
            <h1 className="title">{t('customer.title')}</h1>
            <p className="textMuted">{t('customer.subtitle')}</p>
          </div>
          <div className="pageHeaderActions">
            <button
              type="button"
              onClick={handleRefresh}
              className="btnIcon btnRefresh"
              aria-label={t('nav.refreshAria')}
              title={t('nav.refresh')}
            >
              <RefreshCw size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        {(purchasesError || ordersError) && (
          <div className="banner banner--danger dashboardBanner" role="alert">
            <p>{purchasesError || ordersError}</p>
            <button type="button" onClick={handleRefresh} className="btnSecondary">
              {t('common.retry')}
            </button>
          </div>
        )}

        <div className="dashboardSections">
          <CollapsibleSection title={t('customer.purchasesSection')} meta={purchasesMeta}>
            {purchasesLoading && allPurchases.length === 0 ? (
              <SkeletonList label={t('customer.purchasesLoading')} />
            ) : allPurchases.length === 0 ? (
              <EmptyState
                art="sales"
                title={t('customer.noPurchasesTitle')}
                body={t(hasSuggestions ? 'customer.noPurchasesSuggestBody' : 'customer.noPurchasesBody')}
              />
            ) : (
              <ul className="salesList">
                {allPurchases.map((purchase) => {
                  const isFullyPaid = Boolean(purchase.is_fully_paid);
                  const productName =
                    purchase.product?.name ||
                    (purchase.product_id != null
                      ? t('common.productNumber', { id: purchase.product_id })
                      : t('common.productFallback'));
                  const { totalOwed, progressPct } = purchaseTotals(purchase);
                  const shipping = statusText(purchase.status, t);
                  return (
                    <li key={purchase.id} className="salesListItem">
                      <div
                        className="saleRow saleRowWithImage"
                        role="button"
                        tabIndex={0}
                        onClick={() => openPurchase(purchase)}
                        onKeyDown={activateOnEnterOrSpace}
                        aria-haspopup="dialog"
                        aria-label={[
                          t('customer.purchaseAria', {
                            name: productName,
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
                              getSignedUrl={getProductImageSignedUrl}
                              className="saleImage"
                            />
                          </div>
                        )}
                        <div className="saleBody">
                          <div className="saleMain">
                            <p className="saleClientName">{productName}</p>
                            <p className="saleMeta">
                              {formatDate(purchase.created_at)}
                            </p>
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
            )}
          </CollapsibleSection>

          <SuggestedProductsCarousel onAvailabilityChange={setHasSuggestions} />

          <CollapsibleSection title={t('customer.ordersSection')} meta={ordersMeta}>
            {ordersLoading && orders.length === 0 ? (
              <SkeletonList label={t('customer.ordersLoading')} />
            ) : orders.length === 0 ? (
              <EmptyState art="sales" title={t('customer.noOrdersTitle')} body={t('customer.noOrdersBody')} />
            ) : (
              <div className="articlesGrid">
                {orders.map((order) => {
                  const track = order.track;
                  const isFullyPaid = Boolean(track?.is_fully_paid);
                  const totalOwed =
                    (track?.agreed_fees ?? 0) + (track?.extra_charges_total ?? 0);
                  const progressPct = totalOwed
                    ? Math.min(100, Math.round(((track?.amount_paid_so_far ?? 0) / totalOwed) * 100))
                    : 0;
                  const creationPct = Math.max(0, Math.min(100, order.creation_progress ?? 0));
                  const metaParts: string[] = [];
                  if (order.date_to_deliver) {
                    const date = formatDate(order.date_to_deliver);
                    if (date) metaParts.push(date);
                  }
                  return (
                    <article
                      key={order.id}
                      className="card articleCard"
                      role="button"
                      tabIndex={0}
                      onClick={() => openOrder(order)}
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
                            <span className="purchaseProgressFill" style={{ width: `${creationPct}%` }} />
                          </span>
                        </div>
                        <div className="articleFooter">
                          <div className="articleProgress">
                            <p className="progressTitle">{t('customOrders.paymentProgress')}</p>
                            <span className="purchaseProgressBar" aria-hidden="true">
                              <span className="purchaseProgressFill" style={{ width: `${progressPct}%` }} />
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
            )}
          </CollapsibleSection>
        </div>
      </main>

      {purchaseDetail &&
        (() => {
          const productName =
            purchaseDetail.product?.name ||
            (purchaseDetail.product_id != null
              ? t('common.productNumber', { id: purchaseDetail.product_id })
              : t('common.productFallback'));
          const { totalOwed, progressPct } = purchaseTotals(purchaseDetail);
          const paid = purchaseDetail.amount_paid_so_far ?? 0;
          const pending = Math.max(0, totalOwed - paid);
          const agreedFees = purchaseDetail.agreed_fees ?? 0;
          const extraCharges = purchaseDetail.extra_charges_total ?? 0;
          const date = formatDate(purchaseDetail.created_at);

          return (
            <Modal
              labelledBy="customerPurchaseDetailTitle"
              onClose={purchaseDetailDialog.close}
              closing={purchaseDetailDialog.isClosing}
            >
              <div className="formCardHeader">
                <h2 id="customerPurchaseDetailTitle">{t('customer.purchaseDetailTitle')}</h2>
                <Button variant="icon" className="btnClose" aria-label={t('common.close')} onClick={purchaseDetailDialog.close}>
                  <X size={20} aria-hidden="true" />
                </Button>
              </div>

              <div className="purchaseDetailBody">
                {purchaseDetail.product && (
                  <div className="purchaseDetailMedia">
                    <ProductImage
                      product={purchaseDetail.product}
                      imageVersion={0}
                      getSignedUrl={getProductImageSignedUrl}
                      className="purchaseDetailImage"
                      alt={purchaseDetail.product.name ?? undefined}
                    />
                  </div>
                )}

                <h3 className="purchaseDetailName">{productName}</h3>
                {purchaseDetail.product?.description && (
                  <p className="purchaseDetailDescription">{purchaseDetail.product.description}</p>
                )}

                {date && (
                  <p className="purchaseDetailDate">
                    <span className="purchaseDetailDateLabel">{t('customer.purchaseDate')}</span>
                    {date}
                  </p>
                )}

                <PurchaseStatusProgress status={purchaseDetail.status} variant="vertical" />

                <dl className="keyFigures">
                  <div className="keyFigure">
                    <dt>{t('figures.paid')}</dt>
                    <dd>{formatCurrency(paid)}</dd>
                  </div>
                  <div className="keyFigure">
                    <dt>{t('figures.owed')}</dt>
                    <dd>{formatCurrency(pending)}</dd>
                  </div>
                </dl>

                <dl className="purchaseDetailTotals">
                  <div className="purchaseDetailTotalRow">
                    <dt>{t('purchases.agreedPrice')}</dt>
                    <dd>{formatCurrency(agreedFees)}</dd>
                  </div>
                  <div className="purchaseDetailTotalRow">
                    <dt>{t('extraFees.sectionTitle')}</dt>
                    <dd>{formatCurrency(extraCharges)}</dd>
                  </div>
                  <div className="purchaseDetailTotalRow">
                    <dt>{t('customer.total')}</dt>
                    <dd>{formatCurrency(totalOwed)}</dd>
                  </div>
                </dl>
              </div>

              <div className="paymentsSection">
                <div className="purchaseProgress">
                  <div className="purchaseProgressBar">
                    <div className="purchaseProgressFill" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>

                <section className="financeSubSection">
                  <h3 className="financeSectionTitle">{t('payments.sectionTitle')}</h3>
                  {purchasePayments.length === 0 ? (
                    <p className="fieldHint">{t('payments.empty')}</p>
                  ) : (
                    <ul className="paymentsList">
                      {purchasePayments.map((payment) => (
                        <li key={payment.id} className="paymentItem">
                          <span>{formatCurrency(payment.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="financeSubSection">
                  <h3 className="financeSectionTitle">{t('extraFees.sectionTitle')}</h3>
                  {purchaseExtraFees.length === 0 ? (
                    <p className="fieldHint">{t('extraFees.empty')}</p>
                  ) : (
                    <ul className="paymentsList">
                      {purchaseExtraFees.map((fee) => (
                        <li key={fee.id} className="paymentItem">
                          <span>{formatCurrency(fee.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </Modal>
          );
        })()}

      {orderDetail && (
        <Modal
          labelledBy="customerOrderDetailTitle"
          onClose={orderDetailDialog.close}
          closing={orderDetailDialog.isClosing}
        >
          <div className="formCardHeader">
            <h2 id="customerOrderDetailTitle">{t('customer.orderDetailTitle')}</h2>
            <Button variant="icon" className="btnClose" aria-label={t('common.close')} onClick={orderDetailDialog.close}>
              <X size={20} aria-hidden="true" />
            </Button>
          </div>

          <div className="orderDetailBody">
            <CustomArticleImage
              order={orderDetail}
              imageVersion={imageVersion}
              getSignedUrl={getSignedUrl}
              className="orderDetailImage"
            />
            <h3 className="orderDetailName">{orderDetail.name || t('common.notAvailable')}</h3>
            {orderDetail.description && (
              <p className="orderDetailDescription">{orderDetail.description}</p>
            )}
            {orderDetail.creation_progress != null && (
              <div className="orderDetailProgress">
                <span className="progressTitle">{t('customOrders.orderProgress')}</span>
                <span className="purchaseProgressBar" aria-hidden="true">
                  <span className="purchaseProgressFill" style={{ width: `${creationPct}%` }} />
                </span>
                <span className="purchaseProgressLabel">{orderDetail.creation_progress}%</span>
              </div>
            )}
          </div>

          <div className="paymentsSection">
            <dl className="purchaseDetailTotals">
              <div className="purchaseDetailTotalRow">
                <dt>{t('customOrders.agreedPrice')}</dt>
                <dd>{formatCurrency(orderTrack?.agreed_fees)}</dd>
              </div>
            </dl>
            <span className={`badge ${orderTrack?.is_fully_paid ? 'badge--success' : 'badge--warning'}`}>
              {orderTrack?.is_fully_paid ? t('purchases.paid') : t('purchases.pending')}
            </span>
          </div>
        </Modal>
      )}
    </div>
  );
}
