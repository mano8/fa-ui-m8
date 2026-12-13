import { describe, expect, it } from 'vitest';
import {
  continueWithLabel,
  isProviderId,
  isSigninFailureCode,
  oauthProvidersFromMeta,
  providerDisplayName,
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

describe('isSigninFailureCode', () => {
  it.each(['google_signin_failed', 'oauth_signin_failed', 'testprov_signin_failed'])(
    'recognizes %s',
    (code) => {
      expect(isSigninFailureCode(code)).toBe(true);
    },
  );

  it.each(['access_denied', 'Something went wrong', '_signin_failed'])('ignores %s', (code) => {
    expect(isSigninFailureCode(code)).toBe(false);
  });
});
