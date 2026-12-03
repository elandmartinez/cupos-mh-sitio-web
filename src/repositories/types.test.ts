import { describe, expect, it } from 'vitest';
import { nowIso, repoFailure, repoSuccess, toErrorCode, toErrorMessage } from './types';

describe('repoSuccess', () => {
  it('wraps data with a null error and code', () => {
    expect(repoSuccess(5)).toEqual({ ok: true, data: 5, error: null, code: null });
  });
});

describe('repoFailure', () => {
  it('wraps a readable error with null data and a null code', () => {
    expect(repoFailure(new Error('boom'), 'No se pudo guardar.')).toEqual({
      ok: false,
      data: null,
      error: 'No se pudo guardar. Vuelve a intentarlo.',
      code: null,
    });
  });

  it('stamps a stable code for a known Supabase failure', () => {
    expect(repoFailure('Invalid login credentials', 'No se pudo iniciar sesión.').code).toBe(
      'invalid_credentials',
    );
  });
});

describe('toErrorCode', () => {
  it('maps known messages to stable codes', () => {
    expect(toErrorCode('Invalid login credentials')).toBe('invalid_credentials');
    expect(toErrorCode('Email not confirmed')).toBe('email_not_confirmed');
    expect(toErrorCode('Failed to fetch')).toBe('network');
    expect(toErrorCode(new Error('Email rate limit exceeded'))).toBe('rate_limited');
  });

  it('returns null for unknown or malformed errors', () => {
    expect(toErrorCode('weird')).toBeNull();
    expect(toErrorCode(new Error('some other failure'))).toBeNull();
    expect(toErrorCode(undefined)).toBeNull();
    expect(toErrorCode({ code: 'not-a-message' })).toBeNull();
  });
});

describe('toErrorMessage', () => {
  it('translates known Supabase failures into Spanish', () => {
    expect(toErrorMessage('Invalid login credentials', 'No se pudo iniciar sesión.')).toBe(
      'El correo o la contraseña no coinciden. Revísalos e inténtalo de nuevo.',
    );
    expect(toErrorMessage('Failed to fetch', 'No se pudo cargar.')).toBe(
      'No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.',
    );
  });

  it('appends a next step to an unrecognized fallback', () => {
    expect(toErrorMessage(new Error('weird'), 'No se pudo guardar.')).toBe(
      'No se pudo guardar. Vuelve a intentarlo.',
    );
  });

  it('leaves a fallback that already carries a next step untouched', () => {
    expect(toErrorMessage('weird', 'Revisa tu conexión.')).toBe('Revisa tu conexión.');
  });
});

describe('nowIso', () => {
  it('returns a parseable ISO timestamp', () => {
    expect(Number.isNaN(Date.parse(nowIso()))).toBe(false);
  });
});
