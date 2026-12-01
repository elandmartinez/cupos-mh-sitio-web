import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

interface ModalProps {
  /** id of the element that names the dialog (must be rendered by `children`). */
  labelledBy: string;
  /** Optional id of the element describing the dialog (e.g. a confirm message). */
  describedBy?: string;
  onClose: () => void;
  /** Extra card class, e.g. "purchasesCard" / "confirmCard". */
  cardClassName?: string;
  /**
   * Set while the dialog is playing its exit animation, so the overlay and the
   * card can run `--closing` and fade out before React unmounts them. Comes
   * from `usePresent`; leave unset for a dialog that never animates out.
   */
  closing?: boolean;
  /** "alertdialog" for destructive confirmations, "dialog" (default) otherwise. */
  role?: 'dialog' | 'alertdialog';
  children: ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Nested dialogs each mount their own `Modal` (a detail view opens an edit form,
// or a confirm opens on top), so a per-dialog "remember the old overflow, restore
// it on unmount" lets an outer dialog restore `hidden` after an inner one already
// released it (or vice-versa), leaving the page stuck unscrollable. A shared
// counter locks the body once and releases it only when the last dialog closes.
let scrollLockCount = 0;
let bodyOverflowBeforeLock = '';

function lockBodyScroll(): void {
  if (scrollLockCount === 0) {
    bodyOverflowBeforeLock = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  scrollLockCount++;
}

function unlockBodyScroll(): void {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) {
    document.body.style.overflow = bodyOverflowBeforeLock;
  }
}

/**
 * Shared modal shell: dialog semantics + Escape to close + backdrop click +
 * a focus trap + focus restore + background scroll lock.
 *
 * Three modals used to each re-implement (and omit) this. They now all render
 * through here, so there is exactly one place to get the behaviour right.
 *
 * Presentation (bottom sheet on mobile, centered card from 640px up) lives in
 * `.modalOverlay` / `.formCard` in src/styles/dashboard.css.
 */
export default function Modal({
  labelledBy,
  describedBy,
  onClose,
  cardClassName,
  closing = false,
  role = 'dialog',
  children,
}: ModalProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  // Remember the trigger so focus can go back to it when the dialog closes.
  useEffect(() => {
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    return () => {
      previouslyFocused.current?.focus?.();
    };
  }, []);

  // Lock background scroll while the dialog is open. Reference-counted (see the
  // helpers above) so a stack of dialogs releases the scroll lock only once the
  // outermost one unmounts, regardless of the order they close in.
  useEffect(() => {
    lockBodyScroll();
    return () => unlockBodyScroll();
  }, []);

  // Move focus into the dialog on open (first control, else the card itself).
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const first = card.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    (first ?? card).focus();
  }, []);

  // Escape closes; Tab is trapped inside the dialog. While the dialog is
  // animating out it is already inert, so it stops answering keys.
  useEffect(() => {
    if (closing) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const card = cardRef.current;
      if (!card) return;

      // Only the topmost dialog reacts, so a confirm dialog opened from inside
      // another modal doesn't have its Escape/Tab handled twice.
      const dialogs = document.querySelectorAll<HTMLElement>(
        '[role="dialog"], [role="alertdialog"]'
      );
      if (dialogs[dialogs.length - 1] !== card) return;

      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const items = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.getClientRects().length > 0
      );
      if (items.length === 0) return;

      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;

      if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && (active === first || active === card)) {
        event.preventDefault();
        last.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, closing]);

  return (
    <div
      className={closing ? 'modalOverlay modalOverlay--closing' : 'modalOverlay'}
      onClick={onClose}
    >
      <div
        ref={cardRef}
        className={cardClassName ? `formCard ${cardClassName}` : 'formCard'}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
