import { supabase } from '../lib/supabase';
import { nowIso, repoFailure, repoSuccess } from './types';
import type { RepoResult } from './types';

/** `public.articles_orders_payment_track` — the payment state of one custom order. */
const TABLE = 'articles_orders_payment_track';

/** One row of `public.articles_orders_payment_track`, exactly as the database stores it. */
export interface ArticleOrderPaymentTrack {
  id: number;
  created_at: string;
  updated_at: string | null;
  is_fully_paid: boolean | null;
  agreed_fees: number | null;
  /** App-maintained — the sum of the order's payments (no trigger). */
  amount_paid_so_far: number | null;
  status: string | null;
  /** App-entered — extra charges owed, kept as a single total (not itemized). */
  extra_charges_total: number | null;
  client_gave_starter_payment: boolean | null;
  article_order_id: number | null;
}

/** Columns a caller may set when creating the track (the 1:1 with an order). */
export type CreateArticleOrderPaymentTrackInput = Pick<
  ArticleOrderPaymentTrack,
  'article_order_id' | 'agreed_fees' | 'is_fully_paid' | 'amount_paid_so_far'
>;

/**
 * Editable columns. Payment for a custom order is binary now — a paid flag plus
 * one agreed price — so `client_gave_starter_payment`, `status` and
 * `extra_charges_total` are retired (soft-dropped: never written, left null).
 */
export type PatchArticleOrderPaymentTrackInput = Partial<
  Pick<ArticleOrderPaymentTrack, 'agreed_fees' | 'is_fully_paid' | 'amount_paid_so_far'>
>;

/** One track by id, or `null` when it does not exist. */
async function find(id: number): Promise<RepoResult<ArticleOrderPaymentTrack | null>> {
  try {
    const { data, error } = await supabase.from(TABLE).select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return repoSuccess(data as ArticleOrderPaymentTrack | null);
  } catch (error) {
    return repoFailure(error, 'No se pudo obtener el registro de pagos.');
  }
}

/** The track of one order (1:1), or `null` when the order has none yet. */
async function findByOrderId(orderId: number): Promise<RepoResult<ArticleOrderPaymentTrack | null>> {
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .eq('article_order_id', orderId)
      .maybeSingle();
    if (error) throw error;
    return repoSuccess(data as ArticleOrderPaymentTrack | null);
  } catch (error) {
    return repoFailure(error, 'No se pudo obtener el registro de pagos.');
  }
}

/** Tracks for a set of orders, newest first. */
async function findManyByOrderIds(orderIds: number[]): Promise<RepoResult<ArticleOrderPaymentTrack[]>> {
  if (orderIds.length === 0) return repoSuccess([]);

  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('*')
      .in('article_order_id', orderIds)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return repoSuccess((data ?? []) as ArticleOrderPaymentTrack[]);
  } catch (error) {
    return repoFailure(error, 'No se pudieron obtener los registros de pagos.');
  }
}

/** Create the track for an order (its payment state is supplied by the caller). */
async function create(
  input: CreateArticleOrderPaymentTrackInput
): Promise<RepoResult<ArticleOrderPaymentTrack>> {
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .insert([input])
      .select()
      .single();
    if (error) throw error;
    return repoSuccess(data as ArticleOrderPaymentTrack);
  } catch (error) {
    return repoFailure(error, 'No se pudo crear el registro de pagos.');
  }
}

/** Write the columns present in `patch` (plus `updated_at`) and return the row. */
async function updatePartial(
  id: number,
  patch: PatchArticleOrderPaymentTrackInput
): Promise<RepoResult<ArticleOrderPaymentTrack>> {
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .update({ ...patch, updated_at: nowIso() })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return repoSuccess(data as ArticleOrderPaymentTrack);
  } catch (error) {
    return repoFailure(error, 'No se pudo actualizar el registro de pagos.');
  }
}

/** Delete one track (its payments must be removed first — no cascade). */
async function remove(id: number): Promise<RepoResult<null>> {
  try {
    const { error } = await supabase.from(TABLE).delete().eq('id', id);
    if (error) throw error;
    return repoSuccess(null);
  } catch (error) {
    return repoFailure(error, 'No se pudo eliminar el registro de pagos.');
  }
}

export const articlesOrdersPaymentTrackRepository = {
  find,
  findByOrderId,
  findManyByOrderIds,
  create,
  updatePartial,
  delete: remove,
};

export type ArticlesOrdersPaymentTrackRepository = typeof articlesOrdersPaymentTrackRepository;
