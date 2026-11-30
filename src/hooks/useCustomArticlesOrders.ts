import { useCallback, useState } from 'react';
import { customArticlesOrdersRepository } from '../repositories/customArticlesOrdersRepository';
import { articlesOrdersPaymentTrackRepository } from '../repositories/articlesOrdersPaymentTrackRepository';
import { purchasesPaymentsRepository } from '../repositories/purchasesPaymentsRepository';
import { purchasesExtraFeesRepository } from '../repositories/purchasesExtraFeesRepository';
import type { CustomArticleOrder } from '../repositories/customArticlesOrdersRepository';
import type { ArticleOrderPaymentTrack } from '../repositories/articlesOrdersPaymentTrackRepository';

export type {
  CustomArticleOrder,
  CreateCustomArticleOrderInput,
  UpdateCustomArticleOrderInput,
} from '../repositories/customArticlesOrdersRepository';
export type { ArticleOrderPaymentTrack } from '../repositories/articlesOrdersPaymentTrackRepository';

/** Number of orders fetched per page. */
export const ORDERS_PAGE_SIZE = 10;

/**
 * The agreed price applied when the admin leaves the field blank. It is a
 * default, not a floor — but an unset price reads as `0`/`null`, and both are
 * treated as "blank" here, so the default wins unless a positive number is set.
 */
export const DEFAULT_AGREED_FEES = 1000;

/** A custom order with its 1:1 payment track attached (or `null` if none yet). */
export interface CustomArticleOrderWithTrack extends CustomArticleOrder {
  track: ArticleOrderPaymentTrack | null;
}

/**
 * The form the admin fills for a custom order. Payment is binary — a single
 * "Está pagado" flag plus an agreed price (defaults to 1000 when blank) — so
 * there is no starter payment, itemized payment or extra-charge input here.
 */
export interface CustomArticleOrderFormInput {
  name: string;
  description: string;
  date_to_deliver: string;
  profile_id: string | null;
  /** The agreed price; `null`/`0`/blank falls back to `DEFAULT_AGREED_FEES`. */
  agreed_fees: number | null;
  is_paid: boolean;
  creation_progress: number;
}

/**
 * The custom-orders feature: the order list (each with its payment track) plus
 * create / update / delete. Payment state is binary — a paid flag and one
 * agreed price — so there are no small-payment or extra-charge operations.
 *
 * RLS is the boundary — a customer's `findMany` returns only *their* orders, an
 * admin's returns all — so this one hook serves both the admin section and the
 * read-only customer view.
 */
export function useCustomArticlesOrders() {
  const [orders, setOrders] = useState<CustomArticleOrderWithTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError(null);

    const result = await customArticlesOrdersRepository.findMany();
    if (!result.ok) {
      setError(result.error);
      setLoading(false);
      return;
    }

    const orderIds = result.data.map((order) => order.id);
    const tracksResult = await articlesOrdersPaymentTrackRepository.findManyByOrderIds(orderIds);
    const tracks = tracksResult.ok ? tracksResult.data : [];

    const trackByOrder = new Map<number, ArticleOrderPaymentTrack>();
    for (const track of tracks) {
      if (track.article_order_id != null) trackByOrder.set(track.article_order_id, track);
    }

    setOrders(
      result.data.map((order) => ({ ...order, track: trackByOrder.get(order.id) ?? null }))
    );
    setLoading(false);
  }, []);

  const addOrder = useCallback(async (input: CustomArticleOrderFormInput) => {
    setError(null);
    const agreedFees = input.agreed_fees || DEFAULT_AGREED_FEES;
    // `value` mirrors the agreed price — there is no separate "list value" for a
    // custom order, so both columns carry the same number.
    const orderResult = await customArticlesOrdersRepository.create({
      name: input.name || null,
      description: input.description || null,
      value: agreedFees,
      date_to_deliver: input.date_to_deliver || null,
      last_date_to_deliver: null,
      has_date_to_deliver_been_updated: false,
      profile_id: input.profile_id,
      creation_progress: input.creation_progress,
    });
    if (!orderResult.ok) {
      setError(orderResult.error);
      return { data: null, error: orderResult.error };
    }

    // Binary payment: paid → the agreed price is the amount paid; unpaid → 0.
    const trackResult = await articlesOrdersPaymentTrackRepository.create({
      article_order_id: orderResult.data.id,
      agreed_fees: agreedFees,
      is_fully_paid: input.is_paid,
      amount_paid_so_far: input.is_paid ? agreedFees : 0,
    });

    const track = trackResult.ok ? trackResult.data : null;
    setOrders((prev) => [{ ...orderResult.data, track }, ...prev]);
    return { data: orderResult.data, error: null };
  }, []);

  const updateOrder = useCallback(
    async (order: CustomArticleOrderWithTrack, input: CustomArticleOrderFormInput) => {
      setError(null);
      const agreedFees = input.agreed_fees || DEFAULT_AGREED_FEES;
      const newDate = input.date_to_deliver || null;
      const dateChanged = newDate !== order.date_to_deliver;
      const orderResult = await customArticlesOrdersRepository.updatePartial(order.id, {
        name: input.name || null,
        description: input.description || null,
        value: agreedFees,
        date_to_deliver: newDate,
        // The previous delivery date is kept as the "last" one when the date changes.
        last_date_to_deliver: dateChanged ? order.date_to_deliver : order.last_date_to_deliver,
        has_date_to_deliver_been_updated: dateChanged
          ? true
          : Boolean(order.has_date_to_deliver_been_updated),
        profile_id: input.profile_id,
        creation_progress: input.creation_progress,
      });
      if (!orderResult.ok) {
        setError(orderResult.error);
        return { data: null, error: orderResult.error };
      }

      // Ensure the track exists, then write the binary payment state.
      const trackPatch = {
        agreed_fees: agreedFees,
        is_fully_paid: input.is_paid,
        amount_paid_so_far: input.is_paid ? agreedFees : 0,
      };
      const trackResult = order.track
        ? await articlesOrdersPaymentTrackRepository.updatePartial(order.track.id, trackPatch)
        : await articlesOrdersPaymentTrackRepository.create({
            article_order_id: order.id,
            ...trackPatch,
          });

      const updated: CustomArticleOrderWithTrack = {
        ...orderResult.data,
        track: trackResult.ok ? trackResult.data : order.track,
      };
      setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
      return { data: updated, error: null };
    },
    []
  );

  const deleteOrder = useCallback(async (order: CustomArticleOrderWithTrack) => {
    setError(null);
    // No cascade on the money FKs: remove any (legacy) payments and extra fees,
    // then the track, then the order, so an order never orphans children.
    if (order.track) {
      const paymentsResult = await purchasesPaymentsRepository.findManyForTracks([order.track.id]);
      if (paymentsResult.ok) {
        for (const payment of paymentsResult.data) {
          await purchasesPaymentsRepository.delete(payment.id);
        }
      }
      const feesResult = await purchasesExtraFeesRepository.findManyForTracks([order.track.id]);
      if (feesResult.ok) {
        for (const fee of feesResult.data) {
          await purchasesExtraFeesRepository.delete(fee.id);
        }
      }
      await articlesOrdersPaymentTrackRepository.delete(order.track.id);
    }

    const result = await customArticlesOrdersRepository.delete(order.id);
    if (!result.ok) {
      setError(result.error);
      return { error: result.error };
    }
    setOrders((prev) => prev.filter((o) => o.id !== order.id));
    return { error: null };
  }, []);

  return {
    orders,
    loading,
    error,
    fetchOrders,
    addOrder,
    updateOrder,
    deleteOrder,
  };
}
