import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANGUAGE_STORAGE_KEY } from './languages';

/**
 * `resolveVisitorLanguage` is the code under test here — the stored → browser →
 * `es` resolution, now applied *after* hydration. The singleton's `lng` is
 * deliberately deterministic (`es`) so the SSR and the browser's first paint
 * agree; that is asserted in the second describe block.
 */

async function resolveWith(options: { stored?: string | null; browser?: string }) {
  // A `browser` argument means "client": `window` and `navigator` both exist.
  // Without it we are on the server/build path — no `window`, and even the
  // global `navigator` Node 21+ defines must not be consulted.
  if (options.browser === undefined) {
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('navigator', undefined);
  } else {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { language: options.browser });
  }

  if (options.stored == null) {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {},
    });
  } else {
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key === LANGUAGE_STORAGE_KEY ? options.stored! : null),
      setItem: () => {},
    });
  }

  vi.resetModules();
  const { resolveVisitorLanguage } = await import('./index');
  return resolveVisitorLanguage();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('resolveVisitorLanguage (post-hydration restore)', () => {
  it('uses the browser hint on a first visit (nothing stored)', async () => {
    await expect(resolveWith({ browser: 'en-US' })).resolves.toBe('en');
  });

  it('stays Spanish for a Spanish or unknown browser', async () => {
    await expect(resolveWith({ browser: 'es-CO' })).resolves.toBe('es');
    // `pt-BR` is not a language we ship; only English tags become `en`.
    await expect(resolveWith({ browser: 'pt-BR' })).resolves.toBe('es');
  });

  it('lets a stored choice win over the browser hint', async () => {
    await expect(resolveWith({ stored: 'es', browser: 'en-US' })).resolves.toBe('es');
    await expect(resolveWith({ stored: 'en', browser: 'es-CO' })).resolves.toBe('en');
  });

  it('ignores a stored value it does not ship and falls back to the hint', async () => {
    await expect(resolveWith({ stored: 'klingon', browser: 'en-GB' })).resolves.toBe('en');
  });

  it('defaults to Spanish with no storage and no browser (the server path)', async () => {
    await expect(resolveWith({})).resolves.toBe('es');
  });
});

describe('i18n singleton initialisation', () => {
  it('starts deterministically in Spanish so SSR and the first paint agree', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('navigator', undefined);
    vi.resetModules();
    const { i18n } = await import('./index');
    expect(i18n.language).toBe('es');
  });

  it('ignores the server navigator (Node 21+ global) and stays Spanish', async () => {
    // A server has no `window`, but Node 21+ still defines a global `navigator`
    // carrying the host locale — it must not leak into the initial language.
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('navigator', { language: 'en-US' });
    vi.resetModules();
    const { i18n } = await import('./index');
    expect(i18n.language).toBe('es');
  });
});
