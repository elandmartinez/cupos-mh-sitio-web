import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { authRepository } from '../repositories/authRepository';
import { LanguageSwitch, EyeIcon, EyeOffIcon, FieldError } from './ui';
import monsterHighLogo from '../../public/monster-high-logo-192.webp';

/** Client-side email shape check — the server (Supabase) is the real gate. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The sign-in screen. Copy-free by construction: every string comes from `t()`,
 * and `LanguageSwitch` (which renders unconditionally) is also what keeps
 * `<html lang>` and the shell's copy in step with the chosen language.
 *
 * Errors are validated and rendered in the app's own voice (both languages) —
 * no native browser bubbles — and credential failures are mapped from a stable
 * code so the message follows the visitor's language instead of a hardcoded one.
 */
export default function LoginModal() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  // Focus the email field once the form has hydrated. `autoFocus` is avoided on
  // purpose: on an SSR'd island it can abort React 19 hydration, which leaves the
  // whole island inert (the submit handler never attaches, so the native form
  // submits and the page reloads; the language switch dies with it). A ref +
  // effect runs *after* hydration, so it moves focus without that risk.
  useEffect(() => {
    emailRef.current?.focus();
  }, []);

  /** Map a repository error code to the visitor's language (sign-in verbs). */
  function signInErrorMessage(code: string | null): string {
    switch (code) {
      case 'invalid_credentials':
        return t('auth.errorInvalidCredentials');
      case 'email_not_confirmed':
        return t('auth.errorEmailNotConfirmed');
      case 'rate_limited':
        return t('auth.errorRateLimited');
      case 'network':
        return t('auth.errorNetwork');
      default:
        return t('auth.errorGeneric');
    }
  }

  function validateEmail(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) return t('auth.errorEmailRequired');
    if (!EMAIL_PATTERN.test(trimmed)) return t('auth.errorEmailInvalid');
    return null;
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedEmail = email.trim();

    // Client-side validation in the app's own voice — `noValidate` keeps the
    // browser from competing with these messages in the browser's language.
    const emailErr = validateEmail(trimmedEmail);
    const passwordErr = password ? null : t('auth.errorPasswordRequired');

    setEmailError(emailErr);
    setPasswordError(passwordErr);
    setAuthError(null);

    if (emailErr || passwordErr) {
      document.getElementById(emailErr ? 'email' : 'password')?.focus();
      return;
    }

    setLoading(true);
    const result = await authRepository.signInWithPassword(trimmedEmail, password);

    if (!result.ok) {
      setAuthError(signInErrorMessage(result.code));
      setLoading(false);
      document.getElementById('email')?.focus();
      return;
    }

    window.location.href = '/dashboard';
  };

  return (
    <div className="authShell">
      {/* Language before credentials: a visitor who cannot read the form should
          not have to sign in first to fix that. */}
      <div className="authTopBar">
        <LanguageSwitch />
      </div>

      <header className="authHero">
        <img src={monsterHighLogo.src} alt="" className="authLogo" width="192" height="192" />
        <h1 className="authWordmark">{t('auth.wordmark')}</h1>
        <p className="authTagline">{t('auth.tagline')}</p>
      </header>

      <section className="authCard" aria-labelledby="authTitle">
        <div className="authHeader">
          <h2 id="authTitle" className="authTitle">
            {t('auth.title')}
          </h2>
          <p className="authSubtitle">{t('auth.subtitle')}</p>
        </div>

        <form onSubmit={handleSubmit} className="authForm" noValidate>
          <div className="fieldGroup">
            <label className="label" htmlFor="email">
              {t('auth.email')}
            </label>
            <input
              id="email"
              ref={emailRef}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              spellCheck={false}
              className="input"
              placeholder={t('auth.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={emailError || authError ? true : undefined}
              aria-describedby={emailError ? 'emailError' : authError ? 'authError' : undefined}
              required
            />
            {emailError && <FieldError id="emailError" message={emailError} />}
          </div>

          <div className="fieldGroup">
            <label className="label" htmlFor="password">
              {t('auth.password')}
            </label>
            <div className="passwordField">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                className="input"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={passwordError ? true : undefined}
                aria-describedby={passwordError ? 'passwordError' : undefined}
                required
              />
              <button
                type="button"
                className="passwordToggle"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
            {passwordError && <FieldError id="passwordError" message={passwordError} />}
          </div>

          {authError && <FieldError id="authError" message={authError} />}

          <span className="visuallyHidden" role="status" aria-live="polite">
            {loading ? t('auth.submitting') : ''}
          </span>

          <button type="submit" className="btnPrimary submitBtn" disabled={loading}>
            {loading ? (
              <>
                <span className="spinner" aria-hidden="true" />
                <span>{t('auth.submitting')}</span>
              </>
            ) : (
              t('auth.submit')
            )}
          </button>

        </form>
      </section>
    </div>
  );
}
