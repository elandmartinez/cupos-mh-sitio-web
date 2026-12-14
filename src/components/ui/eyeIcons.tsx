import { Eye, EyeOff } from 'lucide-react';

/**
 * Open-eye and crossed-out-eye icons for the password reveal toggle, shared by
 * the login form and the admin panel's account form. Deliberately
 * `aria-hidden`: the button that hosts them carries its own `aria-label` /
 * `aria-pressed`.
 */
export function EyeIcon() {
  return <Eye size={20} aria-hidden="true" />;
}

export function EyeOffIcon() {
  return <EyeOff size={20} aria-hidden="true" />;
}
