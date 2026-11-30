import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  applyLanguage,
  normaliseLanguage,
  resolveVisitorLanguage,
  syncDocumentLanguage,
  type AppLanguage,
} from '../i18n';

/**
 * The active language and the way to change it.
 *
 * `language` is always `'es' | 'en'` — never `'es-CO'` — so the switch can
 * compare it exactly instead of pattern-matching a locale tag.
 *
 * The i18n singleton starts deterministically at `es` so the SSR and the
 * browser's first paint agree (React hydration would abort on a mismatch). This
 * hook resolves the visitor's stored/browser language *after* hydration and
 * applies it, so a returning English reader still gets English — the restore
 * happens here, not in the singleton's `lng`.
 */
export function useLanguage() {
  const { i18n } = useTranslation();
  const [language, setLanguageState] = useState<AppLanguage>(() =>
    normaliseLanguage(i18n.language)
  );

  // Resolve the visitor's language (stored choice → browser hint) now that
  // we're hydrated. If it differs from the deterministic `es`, apply it — this
  // is the one place a *restore* happens; the switch below is for explicit
  // changes. Either way, push the language into the document (`<html lang>` and
  // the shell strings).
  useEffect(() => {
    const resolved = resolveVisitorLanguage();
    if (resolved !== normaliseLanguage(i18n.language)) {
      void applyLanguage(resolved);
    } else {
      syncDocumentLanguage(resolved);
    }
  }, [i18n]);

  // Track changes made anywhere, not just through `setLanguage` below.
  useEffect(() => {
    const handleChange = (next: string) => setLanguageState(normaliseLanguage(next));
    i18n.on('languageChanged', handleChange);
    return () => {
      i18n.off('languageChanged', handleChange);
    };
  }, [i18n]);

  const setLanguage = useCallback((next: AppLanguage) => {
    void applyLanguage(next);
  }, []);

  return { language, setLanguage };
}
