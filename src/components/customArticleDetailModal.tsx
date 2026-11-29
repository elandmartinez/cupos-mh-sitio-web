import { useTranslation } from 'react-i18next';
import Modal from './modal';
import CustomArticleImage from './customArticleImage';
import { useFormatters } from '../hooks/useFormatters';
import type { CustomArticleOrderWithTrack } from '../hooks/useCustomArticlesOrders';
import type { PurchasePayment } from '../hooks/usePurchasePayments';
import type { PurchaseExtraFee } from '../hooks/useCustomArticlesOrders';

interface CustomArticleDetailModalProps {
  /** The order being read. Its data, never a copy of it. */
  order: CustomArticleOrderWithTrack;
  /** Payments / extra fees already fetched for the order's payment track. */
  payments: PurchasePayment[];
  extraFees: PurchaseExtraFee[];
  /** Bumped by the parent after any upload/rename, so the image re-fetches. */
  imageVersion: number;
  getSignedUrl: (order: { id: number; profile_id: string | null }) => Promise<string | null>;
  onClose: () => void;
  /** True while the dialog plays its exit animation (see `usePresent`). */
  closing?: boolean;
  onEdit: (order: CustomArticleOrderWithTrack) => void;
}

/**
 * The read view of a custom article order — the description the card no longer
 * has room for, plus the order's money, in the same shape the customer's
 * read-only detail shows. The card opens *this* first; editing (and payment
 * management) happens in `CustomArticleOrderModal`, opened by the pencil in the
 * header.
 */
export default function CustomArticleDetailModal({
  order,
  payments,
  extraFees,
  imageVersion,
  getSignedUrl,
  onClose,
  closing = false,
  onEdit,
}: CustomArticleDetailModalProps) {
  const { t } = useTranslation();
  const { formatCurrency } = useFormatters();

  const track = order.track;
  const totalOwed = (track?.agreed_fees ?? 0) + (track?.extra_charges_total ?? 0);
  const progressPct = totalOwed
    ? Math.min(100, Math.round(((track?.amount_paid_so_far ?? 0) / totalOwed) * 100))
    : 0;
  const creationPct = Math.max(0, Math.min(100, order.creation_progress ?? 0));

  return (
    <Modal labelledBy="customArticleDetailTitle" onClose={onClose} closing={closing}>
      <div className="formCardHeader">
        <h2 id="customArticleDetailTitle">{order.name || t('common.notAvailable')}</h2>
        <div className="formCardHeaderActions">
          <button
            type="button"
            onClick={() => onEdit(order)}
            className="btnIcon"
            aria-label={t('common.edit')}
            aria-haspopup="dialog"
          >
            <img src="/edit-icon.png" alt="" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btnIcon btnClose"
            aria-label={t('common.close')}
          >
            ×
          </button>
        </div>
      </div>

      <div className="orderDetailBody">
        <CustomArticleImage
          order={order}
          imageVersion={imageVersion}
          getSignedUrl={getSignedUrl}
          className="orderDetailImage"
          alt={order.name ?? undefined}
        />
        {order.description && <p className="orderDetailDescription">{order.description}</p>}
        {order.creation_progress != null && (
          <div className="orderDetailProgress">
            <span className="progressTitle">{t('customOrders.orderProgress')}</span>
            <span className="purchaseProgressBar" aria-hidden="true">
              <span className="purchaseProgressFill" style={{ width: `${creationPct}%` }} />
            </span>
            <span className="purchaseProgressLabel">{order.creation_progress}%</span>
          </div>
        )}
      </div>

      <div className="paymentsSection">
        <div className="purchaseProgress">
          <div className="purchaseProgressBar">
            <div className="purchaseProgressFill" style={{ width: `${progressPct}%` }} />
          </div>
          <div className="purchaseProgressLabel">
            {formatCurrency(track?.amount_paid_so_far)} / {formatCurrency(totalOwed)}
          </div>
        </div>

        <section className="financeSubSection">
          <h3 className="financeSectionTitle">{t('payments.sectionTitle')}</h3>
          {payments.length === 0 ? (
            <p className="fieldHint">{t('payments.empty')}</p>
          ) : (
            <ul className="paymentsList">
              {payments.map((payment) => (
                <li key={payment.id} className="paymentItem">
                  <span>{formatCurrency(payment.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="financeSubSection">
          <h3 className="financeSectionTitle">{t('extraFees.sectionTitle')}</h3>
          {extraFees.length === 0 ? (
            <p className="fieldHint">{t('extraFees.empty')}</p>
          ) : (
            <ul className="paymentsList">
              {extraFees.map((fee) => (
                <li key={fee.id} className="paymentItem">
                  <span>
                    {fee.reason ? `${fee.reason} · ` : ''}
                    {formatCurrency(fee.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}
