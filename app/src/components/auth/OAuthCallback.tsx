// src/components/auth/OAuthCallback.tsx
import { useEffect } from "react";
import { useOAuthLogin } from "../../hooks/auth/useOAuthLogin";
import { loginErrorHash, type LoginErrorCode } from "../../lib/oauthProviders";
import { AuthProvider } from "./AuthProvider";
import { localePath } from "../../lib/locale";
import { getTranslations, type Locale } from "../../content/i18n/app";

export function readOAuthCallback(location: Location): {
  code: string | null;
  error: string | null;
} {
  const query = new URLSearchParams(location.search);
  const fragment = new URLSearchParams(location.hash.replace(/^#/, ""));
  // fa-auth-m8 hands a refused sign-in back as `#auth_error=<code>`
  // (`google_signin_failed`, `oauth_signin_failed`). The other keys are a
  // provider's own OAuth error parameters.
  const error =
    fragment.get("auth_error") ??
    fragment.get("error_description") ??
    query.get("error_description") ??
    fragment.get("error") ??
    query.get("error");

  return {
    code: fragment.get("auth_code") ?? query.get("auth_code") ?? query.get("code"),
    error,
  };
}

/**
 * The callback page is the same for every provider: fa-auth-m8 hands back a
 * one-time `auth_code` (or an `error`) and the code already names the
 * provider, so nothing here depends on which one the user chose.
 *
 * It never shows an error itself. Every failure goes back to the login page
 * (`#auth_error=<code>`, see `loginErrorHash`), which shows the message where
 * the user can try again.
 */
function CallbackHandler({ locale }: { locale: Locale }) {
  const { complete } = useOAuthLogin();
  const t = getTranslations(locale).auth.callback;

  useEffect(() => {
    const backToLogin = (code: LoginErrorCode) =>
      window.location.replace(localePath(locale, "/auth/login") + loginErrorHash(code));
    const { code, error: oauthError } = readOAuthCallback(window.location);

    if (oauthError) {
      // The issuer's `<provider>_signin_failed` and a provider's own error
      // (`access_denied`, …) alike: one neutral message, never their text.
      backToLogin("signin_failed");
      return;
    }

    if (code) {
      complete(code)
        .then(() => {
          // Relocate user to dashboard account home upon token verification.
          window.location.replace(localePath(locale, "/user/account"));
        })
        .catch(() => backToLogin("exchange_failed"));
    } else {
      backToLogin("missing_code");
    }
  }, [complete, locale]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[300px] gap-3">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      <p className="text-sm text-muted-foreground font-medium">{t.finalizing}</p>
    </div>
  );
}

export function OAuthCallback({ locale }: { locale: Locale }) {
  return (
    <AuthProvider>
      <CallbackHandler locale={locale} />
    </AuthProvider>
  );
}
