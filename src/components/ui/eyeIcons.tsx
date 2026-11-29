/**
 * Open-eye and crossed-out-eye glyphs for the password reveal toggle.
 *
 * Two tiny SVGs shared by every password field that offers a "show/hide"
 * control (the login form and the admin panel's account form). They are
 * deliberately `aria-hidden` — the button that hosts them carries its own
 * `aria-label` / `aria-pressed`, so these glyphs must stay out of the a11y tree.
 */
export function EyeIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function EyeOffIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M6.4 3.5A6.8 6.8 0 0 1 8 3.5c4 0 6.5 4.5 6.5 4.5a11.6 11.6 0 0 1-1.7 2.2M3.3 4.3A10.6 10.6 0 0 0 1.5 8S4 12.5 8 12.5c1 0 2-.3 2.9-.8"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.9 6.6a2 2 0 0 1-2.8 2.8M2 2l12 12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
