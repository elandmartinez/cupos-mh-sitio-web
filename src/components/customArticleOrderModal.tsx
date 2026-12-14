import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePresent } from '../hooks/usePresent';
import { useFormatters } from '../hooks/useFormatters';
import Modal from './modal';
import Button from './button';
import ConfirmModal from './confirmModal';
import { DateInput, FieldError } from './ui';
import type { Profile } from '../hooks/useProfiles';
import {
  DEFAULT_AGREED_FEES,
  type CustomArticleOrder,
  type CustomArticleOrderWithTrack,
  type CustomArticleOrderFormInput,
} from '../hooks/useCustomArticlesOrders';
import { useCustomArticleImages } from '../hooks/useCustomArticleImages';
import CustomArticleImage from './customArticleImage';

interface CustomArticleOrderModalProps {
  /** The order being edited; `null` means "create a new one". */
  order: CustomArticleOrderWithTrack | null;
  /** Admin-only profile list, for the "owner account" selector. */
  profiles: Profile[];
  onClose: () => void;
  closing?: boolean;
  /** Called after a successful save, so the host can close this form *and* any
   *  detail modal behind it and leave the operator back on the list. */
  onSaved?: () => void;
  addOrder: (
    input: CustomArticleOrderFormInput
  ) => Promise<{ data: CustomArticleOrder | null; error: string | null }>;
  updateOrder: (
    order: CustomArticleOrderWithTrack,
    input: CustomArticleOrderFormInput
  ) => Promise<{ data: CustomArticleOrderWithTrack | null; error: string | null }>;
  deleteOrder: (order: CustomArticleOrderWithTrack) => Promise<{ error: string | null }>;
}

interface OrderFormState {
  name: string;
  description: string;
  date_to_deliver: string;
  profile_id: string;
  /** `null` means "left blank" → the hook applies the 1000 default. */
  agreed_fees: number | null;
  is_paid: boolean;
  creation_progress: number;
}

/** Per-field validation messages, keyed by form field name. */
interface FormFieldErrors {
  date_to_deliver?: string;
  agreed_fees?: string;
  profile_id?: string;
}

/**
 * The one modal for a custom article order: the order form plus a binary
 * payment state — an "Está pagado" checkbox and an agreed price (default 1000).
 * Small payments and extra charges are no longer handled for custom orders, so
 * there is no payment/fee management here.
 */
export default function CustomArticleOrderModal({
  order = null,
  profiles,
  onClose,
  closing = false,
  onSaved,
  addOrder,
  updateOrder,
  deleteOrder,
}: CustomArticleOrderModalProps) {
  const { t } = useTranslation();
  const { formatDate } = useFormatters();
  const isEditing = order != null;
  const titleId = useId();

  // The live order, so a second save (without reopening) shifts the *latest*
  // delivery date — not the snapshot the modal opened with.
  const [currentOrder, setCurrentOrder] = useState<CustomArticleOrderWithTrack | null>(order);
  const [form, setForm] = useState<OrderFormState>(() => ({
    name: order?.name ?? '',
    description: order?.description ?? '',
    date_to_deliver: order?.date_to_deliver ?? '',
    profile_id: order?.profile_id ?? '',
    agreed_fees: order?.track?.agreed_fees || null,
    is_paid: order?.track?.is_fully_paid ?? false,
    creation_progress: order?.creation_progress ?? 0,
  }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});

  const deleteOrderDialog = usePresent<CustomArticleOrderWithTrack>();

  // Image handling (mirrors the product form): a pending selection for upload,
  // plus the current image shown in edit mode.
  const { uploadImage, removeImage, moveImage, getSignedUrl } = useCustomArticleImages();
  const [pendingImage, setPendingImage] = useState<File | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(null);
  const [currentImageVisible, setCurrentImageVisible] = useState(true);
  const [imageVersion, setImageVersion] = useState(0);

  const toInput = (): CustomArticleOrderFormInput => ({
    name: form.name,
    description: form.description,
    date_to_deliver: form.date_to_deliver,
    profile_id: form.profile_id || null,
    agreed_fees: form.agreed_fees,
    is_paid: form.is_paid,
    creation_progress: form.creation_progress,
  });

  /** Drop a field's error once the user edits it, so the message clears as they fix it. */
  const clearFieldError = (name: keyof FormFieldErrors) => {
    setFieldErrors((prev) => {
      if (!(name in prev)) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const validateForm = (): FormFieldErrors => {
    const errors: FormFieldErrors = {};

    if (!form.profile_id) {
      errors.profile_id = t('customOrders.ownerRequired');
    }

    if (form.date_to_deliver) {
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (form.date_to_deliver < todayIso) {
        errors.date_to_deliver = t('customOrders.datePast');
      }
    }

    if (form.agreed_fees != null && (Number.isNaN(form.agreed_fees) || form.agreed_fees < 0)) {
      errors.agreed_fees = t('customOrders.priceMin');
    }

    return errors;
  };

  const handleTextChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    if (name === 'agreed_fees') {
      setForm((prev) => ({ ...prev, agreed_fees: value === '' ? null : parseInt(value, 10) }));
      clearFieldError('agreed_fees');
    } else if (name === 'creation_progress') {
      setForm((prev) => ({ ...prev, creation_progress: value ? parseInt(value, 10) : 0 }));
    } else {
      setForm((prev) => ({ ...prev, [name]: value }));
      if (name === 'profile_id') clearFieldError('profile_id');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSaving(true);

    if (isEditing && currentOrder) {
      const result = await updateOrder(currentOrder, toInput());
      if (result.error) {
        setSaving(false);
        setError(result.error);
        return;
      }
      if (result.data) {
        const ownerChanged = result.data.profile_id !== currentOrder.profile_id;

        if (pendingImage) {
          // A failed upload must not look like a successful save: surface the
          // error and leave the form open (the order itself is already saved).
          const upload = await uploadImage(result.data, pendingImage);
          if (upload.error) {
            setSaving(false);
            setError(upload.error);
            return;
          }
          // The file was keyed under the old owner's folder; the new upload lands
          // under the new owner, so the orphaned old file is removed.
          if (ownerChanged) {
            await removeImage(currentOrder);
          }
          clearPendingImage();
          setCurrentImageVisible(true);
          bumpImageVersion();
        } else if (ownerChanged) {
          await moveImage(currentOrder, result.data);
          bumpImageVersion();
        }

        setCurrentOrder(result.data);
      }
      setSaving(false);
      // Close the form (and, via the host's `onSaved`, any detail modal behind
      // it) so the operator lands back on the list they were viewing.
      onSaved?.();
      return;
    }

    const result = await addOrder(toInput());
    if (result.error) {
      setSaving(false);
      setError(result.error);
      return;
    }
    if (result.data && pendingImage) {
      const upload = await uploadImage(result.data, pendingImage);
      if (upload.error) {
        setSaving(false);
        setError(upload.error);
        return;
      }
    }
    setSaving(false);
    onClose();
  };

  const handleConfirmDeleteOrder = async () => {
    const orderToDelete = deleteOrderDialog.value;
    if (!orderToDelete) return;
    deleteOrderDialog.close();
    await deleteOrder(orderToDelete);
    onClose();
  };

  const clearPendingImage = () => {
    setPendingImagePreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPendingImage(null);
  };

  const bumpImageVersion = () => setImageVersion((v) => v + 1);

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow selecting the same file again later
    if (!file) return;
    // Create the object URL outside the state updater — updater functions must
    // be pure, and `createObjectURL` is a side effect that would otherwise leak
    // a fresh blob every time React re-runs the updater.
    const nextUrl = URL.createObjectURL(file);
    setPendingImagePreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setPendingImage(file);
  };

  const handleDeleteCurrentImage = async () => {
    if (!currentOrder) return;
    await removeImage(currentOrder);
    setCurrentImageVisible(false);
    bumpImageVersion();
  };

  const orderToDelete = deleteOrderDialog.value;

  return (
    <>
      <Modal labelledBy={titleId} onClose={onClose} cardClassName="purchasesCard" closing={closing}>
        <div className="formCardHeader">
          <h2 id={titleId}>
            {isEditing ? t('customOrders.editTitle') : t('customOrders.createTitle')}
          </h2>
          <Button variant="icon" className="btnClose" aria-label={t('common.close')} onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </Button>
        </div>

        <div className="articleImageArea">
          {isEditing && currentImageVisible && !pendingImage && currentOrder && (
            <CustomArticleImage
              order={currentOrder}
              imageVersion={imageVersion}
              getSignedUrl={getSignedUrl}
              className="articleModalImage"
              onMissing={() => setCurrentImageVisible(false)}
            />
          )}
          {pendingImage && pendingImagePreview && (
            <img
              src={pendingImagePreview}
              alt=""
              className="articleModalImage"
              decoding="async"
            />
          )}
          <input
            id={`${titleId}-image`}
            type="file"
            accept="image/*"
            onChange={handleFileSelected}
            className="fileInput"
            aria-label={t('products.image')}
          />
          <p className="fieldHint">{t('products.imageHint')}</p>
          {isEditing && currentImageVisible && !pendingImage && (
            <button
              type="button"
              onClick={handleDeleteCurrentImage}
              className="btnGhost btnGhost--danger"
            >
              {t('products.removeCurrentImageAria')}
            </button>
          )}
          {pendingImage && (
            <button
              type="button"
              onClick={clearPendingImage}
              className="btnGhost btnGhost--danger"
            >
              {t('products.discardSelectedImageAria')}
            </button>
          )}
        </div>

        {error && (
          <div className="banner banner--danger" role="alert">
            <p>{error}</p>
          </div>
        )}

        <form onSubmit={handleSave} className="form">
          <div className="fieldGroup">
            <label className="label" htmlFor={`${titleId}-name`}>
              {t('customOrders.name')}
            </label>
            <input
              id={`${titleId}-name`}
              type="text"
              name="name"
              value={form.name}
              onChange={handleTextChange}
              autoComplete="off"
              required
              className="input"
            />
          </div>

          <div className="fieldGroup">
            <label className="label" htmlFor={`${titleId}-description`}>
              {t('customOrders.description')}
            </label>
            <textarea
              id={`${titleId}-description`}
              name="description"
              value={form.description}
              onChange={handleTextChange}
              className="textarea"
            />
          </div>

          <div className="fieldGroup">
            <label className="label" htmlFor={`${titleId}-date`}>
              {t('customOrders.dateToDeliver')}
            </label>
            <DateInput
              id={`${titleId}-date`}
              value={form.date_to_deliver}
              onChange={(iso) => {
                setForm((prev) => ({ ...prev, date_to_deliver: iso }));
                clearFieldError('date_to_deliver');
              }}
              className="input"
              invalid={Boolean(fieldErrors.date_to_deliver)}
              ariaDescribedBy={fieldErrors.date_to_deliver ? `${titleId}-date-error` : undefined}
            />
            {isEditing && currentOrder?.last_date_to_deliver && (
              <p className="fieldHint">
                {t('customOrders.lastDateToDeliver')}: {formatDate(currentOrder.last_date_to_deliver)}
              </p>
            )}
            {fieldErrors.date_to_deliver && (
              <FieldError id={`${titleId}-date-error`} message={fieldErrors.date_to_deliver} />
            )}
          </div>

          <div className="fieldGroup">
            <label className="label" htmlFor={`${titleId}-owner`}>
              {t('customOrders.owner')}
            </label>
            <select
              id={`${titleId}-owner`}
              name="profile_id"
              value={form.profile_id}
              onChange={handleTextChange}
              className="input"
              aria-invalid={fieldErrors.profile_id ? true : undefined}
              aria-describedby={fieldErrors.profile_id ? `${titleId}-owner-error` : undefined}
            >
              <option value="">{t('customOrders.ownerPlaceholder')}</option>
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.role === 'ADMIN' ? t('customOrders.ownerAdmin') : t('customOrders.ownerCustomer')}
                  {' · '}
                  {profile.name || profile.email || profile.id.slice(0, 8)}
                </option>
              ))}
            </select>
            {fieldErrors.profile_id && (
              <FieldError id={`${titleId}-owner-error`} message={fieldErrors.profile_id} />
            )}
          </div>

          <div className="fieldGroup">
            <label className="label" htmlFor={`${titleId}-fees`}>
              {t('customOrders.agreedPrice')}
            </label>
            <input
              id={`${titleId}-fees`}
              type="number"
              name="agreed_fees"
              inputMode="numeric"
              step="1"
              value={form.agreed_fees ?? ''}
              onChange={handleTextChange}
              className="input"
              aria-invalid={fieldErrors.agreed_fees ? true : undefined}
              aria-describedby={fieldErrors.agreed_fees ? `${titleId}-fees-error` : undefined}
            />
            <p className="fieldHint">{t('customOrders.agreedPriceHint')}</p>
            {fieldErrors.agreed_fees && (
              <FieldError id={`${titleId}-fees-error`} message={fieldErrors.agreed_fees} />
            )}
          </div>

          <div className="fieldGroup">
            <label className="label" htmlFor={`${titleId}-creationProgress`}>
              {t('customOrders.creationProgress')}
            </label>
            <input
              id={`${titleId}-creationProgress`}
              type="range"
              min={0}
              max={100}
              step={1}
              name="creation_progress"
              value={form.creation_progress}
              onChange={handleTextChange}
              className="rangeInput"
            />
            <span className="rangeReadout">{form.creation_progress}%</span>
          </div>

          <div className="fieldGroup">
            <label className="checkboxLabel">
              <input
                type="checkbox"
                name="is_paid"
                checked={form.is_paid}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setForm((prev) => ({
                    ...prev,
                    is_paid: checked,
                    // Turning "paid" on with an unset price (blank or 0) auto-fills
                    // the default (1000) so the operator sees the value that will
                    // actually be saved.
                    agreed_fees:
                      checked && (prev.agreed_fees == null || prev.agreed_fees === 0)
                        ? DEFAULT_AGREED_FEES
                        : prev.agreed_fees,
                  }));
                }}
              />
              {t('customOrders.isPaid')}
            </label>
          </div>

          <div className="buttonGroup">
            <Button variant="primary" type="submit" loading={saving}>
              {isEditing ? t('common.saveChanges') : t('customOrders.create')}
            </Button>
          </div>
        </form>

        {isEditing && (
          <div className="purchaseDeleteRow">
            <Button
              variant="ghost-danger"
              onClick={() => deleteOrderDialog.open(order)}
              aria-haspopup="dialog"
            >
              {t('customOrders.deleteLabel')}
            </Button>
          </div>
        )}
      </Modal>

      {orderToDelete && (
        <ConfirmModal
          title={t('customOrders.deleteTitle')}
          message={t('customOrders.deleteMessage', { name: orderToDelete.name })}
          confirmLabel={t('customOrders.deleteConfirm')}
          onConfirm={handleConfirmDeleteOrder}
          onCancel={deleteOrderDialog.close}
          closing={deleteOrderDialog.isClosing}
        />
      )}
    </>
  );
}
