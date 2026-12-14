import { Pencil, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './modal';
import CustomArticleImage from './customArticleImage';
import { useFormatters } from '../hooks/useFormatters';
import type { CustomArticleOrderWithTrack } from '../hooks/useCustomArticlesOrders';

interface CustomArticleDetailModalProps {
  /** The order being read. Its data, never a copy of it. */
  order: CustomArticleOrderWithTrack;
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
 * has room for, plus the order's binary money state (agreed price + paid flag).
 * The card opens *this* first; editing happens in `CustomArticleOrderModal`,
 * opened by the pencil in the header.
 */
export default function CustomArticleDetailModal({
  order,
  imageVersion,
  getSignedUrl,
  onClose,
  closing = false,
  onEdit,
}: CustomArticleDetailModalProps) {
  const { t } = useTranslation();
  const { formatCurrency } = useFormatters();

  const track = order.track;
  const isPaid = Boolean(track?.is_fully_paid);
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
            <Pencil size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btnIcon btnClose"
            aria-label={t('common.close')}
          >
            <X size={20} aria-hidden="true" />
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
        <dl className="purchaseDetailTotals">
          <div className="purchaseDetailTotalRow">
            <dt>{t('customOrders.agreedPrice')}</dt>
            <dd>{formatCurrency(track?.agreed_fees)}</dd>
          </div>
        </dl>
        <span className={`badge ${isPaid ? 'badge--success' : 'badge--warning'}`}>
          {isPaid ? t('purchases.paid') : t('purchases.pending')}
        </span>
      </div>
    </Modal>
  );
}
