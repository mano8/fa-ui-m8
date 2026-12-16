// src/components/auth/OAuthCallback.tsx
import { useEffect, useState } from "react";
import { useOAuthLogin } from "../../hooks/auth/useOAuthLogin";
import { isSigninFailureCode } from "../../lib/oauthProviders";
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
 */
function CallbackHandler({ locale }: { locale: Locale }) {
  const { complete } = useOAuthLogin();
  const t = getTranslations(locale).auth.callback;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const { code, error: oauthError } = readOAuthCallback(window.location);

    if (oauthError) {
      // `google_signin_failed`, `oauth_signin_failed`: one neutral message.
      setError(isSigninFailureCode(oauthError) ? t.signinFailed : oauthError);
      return;
    }

    if (code) {
      complete(code)
        .then(() => {
          // Relocate user to dashboard account home upon token verification.
          window.location.replace(localePath(locale, "/user/account"));
        })
        .catch((err) => {
          setError(err.message || t.payloadFailed);
        });
    } else {
      setError(t.missingCode);
    }
  }, [complete, locale, t.missingCode, t.payloadFailed, t.signinFailed]);

  if (error) {
    return (
      <div className="max-w-md mx-auto my-12 p-4 border border-destructive bg-destructive/10 rounded-md text-destructive text-center">
        <h3 className="font-bold">{t.failureTitle}</h3>
        <p className="text-sm mt-1">{error}</p>
        <a href={localePath(locale, "/auth/login")} className="mt-4 inline-block text-xs underline font-medium">{t.returnToLogin}</a>
      </div>
    );
  }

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
