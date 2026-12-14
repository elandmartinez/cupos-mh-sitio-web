import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { productsRepository } from '../repositories/productsRepository';
import type { Product } from '../repositories/productsRepository';
import { useProductImages } from '../hooks/useProductImages';
import { useFormatters } from '../hooks/useFormatters';
import { usePresent } from '../hooks/usePresent';
import CollapsibleSection from './collapsibleSection';
import ProductImage from './productImage';
import Modal from './modal';
import Button from './button';

/**
 * A horizontal carousel of the catalogue's products, shown to **customers** only
 * (it lives in `CustomerDashboard`, never in the admin screen) as a soft
 * "you might like" strip between their purchases and their custom orders.
 *
 * It never auto-advances: the only movement is the visitor pressing the side
 * arrows, each disabled when there is nothing further in that direction. Each
 * card shows just the image and the name; tapping a card opens a read-only
 * detail (image, name, description, price, stock) with a green "Adquirir con un
 * asesor" button that is deliberately inert for now (it will later open a
 * WhatsApp chat).
 */
interface SuggestedProductsCarouselProps {
  /** Told whether there are suggestions actually on screen (not loading or failed). */
  onAvailabilityChange?: (hasSuggestions: boolean) => void;
}

export default function SuggestedProductsCarousel({
  onAvailabilityChange,
}: SuggestedProductsCarouselProps) {
  const { t } = useTranslation();
  const { formatCurrency } = useFormatters();
  const { getSignedUrl } = useProductImages();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const detailDialog = usePresent<Product>();

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await productsRepository.findMany();
    if (!result.ok) {
      setError(result.error);
      setLoading(false);
      return;
    }
    setProducts(result.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  const hasSuggestions = !loading && !error && products.length > 0;
  useEffect(() => {
    onAvailabilityChange?.(hasSuggestions);
  }, [hasSuggestions, onAvailabilityChange]);

  // A move is offered only when there is something further to scroll into.
  const updateArrows = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 0);
    setCanScrollRight(el.scrollLeft < maxScroll - 1);
  }, []);

  // Recompute on scroll and on resize, and whenever the product list changes
  // (the track's scrollable width grows as cards mount).
  useEffect(() => {
    updateArrows();
    const el = trackRef.current;
    if (!el) return;
    el.addEventListener('scroll', updateArrows, { passive: true });
    window.addEventListener('resize', updateArrows);
    return () => {
      el.removeEventListener('scroll', updateArrows);
      window.removeEventListener('resize', updateArrows);
    };
  }, [updateArrows, products]);

  const scrollByPage = useCallback((direction: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Scroll slightly less than a full viewport so a card peeks at the edge,
    // signalling there is more in that direction.
    el.scrollBy({
      left: direction * el.clientWidth * 0.85,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }, []);

  // Nothing to suggest: hide the whole section rather than render an empty
  // carousel with two dead arrows.
  if (!loading && !error && products.length === 0) {
    return null;
  }

  const detailProduct = detailDialog.value;
  const detailName = detailProduct?.name || t('common.notAvailable');
  const detailPrice =
    detailProduct != null && detailProduct.value != null
      ? formatCurrency(detailProduct.value)
      : t('common.notAvailable');

  return (
    <CollapsibleSection title={t('customer.suggestedTitle')}>
      {loading ? (
        <div className="suggestedCarousel" role="status" aria-live="polite">
          <span className="visuallyHidden">{t('products.loading')}</span>
          <div className="suggestedTrack suggestedTrack--static">
            {Array.from({ length: 4 }, (_, index) => (
              <span key={`suggested-skeleton-${index}`} className="suggestedSkeleton" aria-hidden="true" />
            ))}
          </div>
        </div>
      ) : error ? (
        <div className="banner banner--danger" role="alert">
          <p>{error}</p>
          <button type="button" className="btnSecondary" onClick={() => void fetchProducts()}>
            {t('common.retry')}
          </button>
        </div>
      ) : (
        <div className="suggestedCarousel">
          <button
            type="button"
            className="suggestedArrow suggestedArrow--prev"
            onClick={() => scrollByPage(-1)}
            disabled={!canScrollLeft}
            aria-label={t('customer.suggestedPrevAria')}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>

          <div className="suggestedTrack" ref={trackRef}>
            {products.map((product) => (
              <button
                key={product.id}
                type="button"
                className="suggestedCard"
                onClick={() => detailDialog.open(product)}
                aria-haspopup="dialog"
              >
                <span className="suggestedCardMedia">
                  <ProductImage
                    product={product}
                    imageVersion={0}
                    getSignedUrl={getSignedUrl}
                    className="suggestedCardImage"
                  />
                </span>
                <span className="suggestedCardName">{product.name || t('common.notAvailable')}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            className="suggestedArrow suggestedArrow--next"
            onClick={() => scrollByPage(1)}
            disabled={!canScrollRight}
            aria-label={t('customer.suggestedNextAria')}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      )}

      {detailProduct && (
        <Modal
          labelledBy="suggestedProductDialogTitle"
          onClose={detailDialog.close}
          closing={detailDialog.isClosing}
        >
          <div className="formCardHeader">
            <h2 id="suggestedProductDialogTitle">{detailName}</h2>
            <Button
              variant="icon"
              className="btnClose"
              aria-label={t('common.close')}
              onClick={detailDialog.close}
            >
              <X size={20} aria-hidden="true" />
            </Button>
          </div>

          <div className="advisorDialogBody">
            <ProductImage
              product={detailProduct}
              imageVersion={0}
              getSignedUrl={getSignedUrl}
              className="advisorDialogImage"
            />
            <dl className="advisorDialogDescription">
              <dt>{t('customer.suggestedDescriptionLabel')}</dt>
              <dd>{detailProduct.description || 'N/A'}</dd>
            </dl>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end' }}>
              <dl className="advisorDialogPrice">
                <dt>{t('customer.suggestedPriceLabel')}</dt>
                <dd>{detailPrice}</dd>
              </dl>
              <p className="advisorDialogStock">
                {t('products.stockCount', { count: detailProduct.stock ?? 0 })}
              </p>
            </div>
            <button type="button" className="btnAdvisor advisorDialogAction">
              {t('customer.advisorAction')}
            </button>
          </div>
        </Modal>
      )}
    </CollapsibleSection>
  );
}
