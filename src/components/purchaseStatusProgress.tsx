import { MapPin, Package, PackageCheck, Plane, Truck, Warehouse } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { PurchaseStatus } from '../repositories/clientsPurchasesRepository';

const STATUS_STEPS = [
  { status: 'shipping_to_locker_abroad', Icon: Package, descKey: 'purchases.statusShippingToLockerAbroadDesc' },
  { status: 'at_locker_abroad', Icon: Warehouse, descKey: 'purchases.statusAtLockerAbroadDesc' },
  { status: 'shipping_to_colombia', Icon: Plane, descKey: 'purchases.statusShippingToColombiaDesc' },
  { status: 'at_colombia', Icon: MapPin, descKey: 'purchases.statusAtColombiaDesc' },
  { status: 'shipping_to_client', Icon: Truck, descKey: 'purchases.statusShippingToClientDesc' },
  { status: 'product_delivered_to_customer', Icon: PackageCheck, descKey: 'purchases.statusProductDeliveredDesc' },
] as const;

/** Legacy rows (pre-migration) may still carry `shipping_to_you`. */
function normalize(status: string | null): string | null {
  return status === 'shipping_to_you' ? 'shipping_to_client' : status;
}

/** The label of one status, or null when unknown (`null`, legacy `bought`). */
export function statusText(status: string | null, t: TFunction): string | null {
  switch (normalize(status)) {
    case 'shipping_to_locker_abroad': return t('purchases.statusShippingToLockerAbroad');
    case 'at_locker_abroad': return t('purchases.statusAtLockerAbroad');
    case 'shipping_to_colombia': return t('purchases.statusShippingToColombia');
    case 'at_colombia': return t('purchases.statusAtColombia');
    case 'shipping_to_client': return t('purchases.statusShippingToClient');
    case 'product_delivered_to_customer': return t('purchases.statusProductDelivered');
    default: return null;
  }
}

interface PurchaseStatusProgressProps {
  status: PurchaseStatus | null;
  /** `vertical` for detail dialogs, `compact` for list cards. */
  variant?: 'vertical' | 'compact';
}

/**
 * The shipping lifecycle as an ordered list. Every step keeps a text label (in
 * `compact` only the current one is visible) and the current step carries
 * `aria-current="step"`; the icons are decorative.
 */
export default function PurchaseStatusProgress({ status, variant = 'compact' }: PurchaseStatusProgressProps) {
  const { t } = useTranslation();
  const normalized = normalize(status);
  const currentIndex = STATUS_STEPS.findIndex((s) => s.status === normalized); // -1 when unknown
  return (
    <ol className={`statusProgress statusProgress--${variant}`} aria-label={t('purchases.status')}>
      {STATUS_STEPS.map(({ status: step, Icon, descKey }, i) => {
        const isCurrent = i === currentIndex;
        const isComplete = i < currentIndex;
        return (
          <li
            key={step}
            className={`statusStep${isComplete ? ' is-complete' : ''}${isCurrent ? ' is-current' : ''}`}
            aria-current={isCurrent ? 'step' : undefined}
          >
            <Icon className="statusIcon" size={32} aria-hidden="true" />
            <span className={variant === 'compact' && !isCurrent ? 'statusLabel visuallyHidden' : 'statusLabel'}>
              {statusText(step, t)}
            </span>
            {i < STATUS_STEPS.length - 1 && (
              <span className="statusConnector" aria-hidden="true">
                {isComplete && <span className="statusConnectorFill" />}
              </span>
            )}
            {variant === 'vertical' && isCurrent && (
              <span className="statusDescription">{t(descKey)}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
