import { describe, expect, it } from 'vitest';
import {
  continueWithLabel,
  isProviderId,
  loginErrorHash,
  oauthProvidersFromMeta,
  providerDisplayName,
  readLoginError,
  resolveLoginProviders,
} from '@/lib/oauthProviders';

describe('isProviderId', () => {
  it.each(['google', 'github', 'testprov', 'my-idp_2', 'ab'])('accepts %s', (id) => {
    expect(isProviderId(id)).toBe(true);
  });

  it.each(['', 'a', 'GitHub', '1google', 'git hub', 'a'.repeat(33), '../x', 42, null])(
    'refuses %s',
    (id) => {
      expect(isProviderId(id)).toBe(false);
    },
  );
});

describe('oauthProvidersFromMeta', () => {
  it('reads the published ids, dropping malformed and duplicate entries', () => {
    expect(
      oauthProvidersFromMeta({ oauth_providers: ['google', 'testprov', 'BAD', 7, 'google'] }),
    ).toEqual(['google', 'testprov']);
  });

  it('keeps an empty list: the issuer enables no provider', () => {
    expect(oauthProvidersFromMeta({ oauth_providers: [] })).toEqual([]);
  });

  it.each([null, undefined, 'meta', { service: 'fa-auth-m8' }, { oauth_providers: 'google' }])(
    'returns null when the issuer publishes no list (%s)',
    (meta) => {
      expect(oauthProvidersFromMeta(meta)).toBeNull();
    },
  );
});

describe('resolveLoginProviders', () => {
  it('offers every provider the issuer publishes', () => {
    expect(resolveLoginProviders(['google', 'testprov'], 'en', {})).toEqual(['google', 'testprov']);
  });

  it('falls back to Google alone for an issuer without the list', () => {
    expect(resolveLoginProviders(null, 'en', {})).toEqual(['google']);
  });

  it('PUBLIC_AUTH_GOOGLE_ENABLED=false still hides Google, and only Google', () => {
    const env = { PUBLIC_AUTH_GOOGLE_ENABLED: 'false' };
    expect(resolveLoginProviders(['google', 'testprov'], 'en', env)).toEqual(['testprov']);
    expect(resolveLoginProviders(null, 'en', env)).toEqual([]);
  });

  it('offers nothing when the redirect target is refused', () => {
    const env = { PUBLIC_AUTH_OAUTH_REDIRECT: 'chrome-extension://abc/callback' };
    expect(resolveLoginProviders(['google', 'testprov'], 'en', env)).toEqual([]);
  });

  it('reads import.meta.env by default', () => {
    expect(resolveLoginProviders(['testprov'], 'en')).toEqual(['testprov']);
  });
});

describe('labels', () => {
  it('names known providers and capitalizes the rest', () => {
    expect(providerDisplayName('github')).toBe('GitHub');
    expect(providerDisplayName('google')).toBe('Google');
    expect(providerDisplayName('testprov')).toBe('Testprov');
  });

  it('fills the {provider} template', () => {
    expect(continueWithLabel('Continue with {provider}', 'github')).toBe('Continue with GitHub');
  });
});

describe('loginErrorHash', () => {
  it.each(['signin_failed', 'exchange_failed', 'missing_code'] as const)('carries %s', (code) => {
    expect(loginErrorHash(code)).toBe(`#auth_error=${code}`);
    expect(readLoginError(loginErrorHash(code))).toBe(code);
  });
});

describe('readLoginError', () => {
  it.each(['', '#', '#registered=true', '#error=access_denied'])('finds none in %j', (hash) => {
    expect(readLoginError(hash)).toBeNull();
  });

  it.each([
    'google_signin_failed',
    'oauth_signin_failed',
    'access_denied',
    '',
    '<script>alert(1)</script>',
  ])('reads auth_error=%j as signin_failed', (value) => {
    expect(readLoginError(`#auth_error=${encodeURIComponent(value)}`)).toBe('signin_failed');
  });

  it('reads the fragment with or without its leading #', () => {
    expect(readLoginError('auth_error=missing_code')).toBe('missing_code');
  });
});
