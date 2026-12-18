// src/components/auth/LoginPageApp.tsx
import { useEffect, useState } from "react";
import { AuthProvider } from "./AuthProvider";
import { useAuth } from "../../hooks/auth/useAuth";
import { LoginForm } from "./LoginForm";
import { localePath } from "../../lib/locale";
import { readLoginError, type LoginErrorCode } from "../../lib/oauthProviders";
import { getTranslations, type Locale } from "../../content/i18n/app";

function LoginShield({ locale }: { locale: Locale }) {
  const { status } = useAuth();
  const t = getTranslations(locale);
  const [isSuccessBanner, setIsSuccessBanner] = useState(false);
  // A sign-in that failed after leaving this page (an OAuth provider, the
  // callback's code exchange) comes back here as `#auth_error=<code>`.
  const [loginError] = useState<LoginErrorCode | null>(() =>
    typeof window === "undefined" ? null : readLoginError(window.location.hash),
  );
  const loginErrorMessages: Record<LoginErrorCode, string> = {
    signin_failed: t.auth.callback.signinFailed,
    exchange_failed: t.auth.callback.payloadFailed,
    missing_code: t.auth.callback.missingCode,
  };

  useEffect(() => {
    // Shown once: drop the fragment so a reload or a shared link does not
    // show the message again.
    if (loginError) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, [loginError]);

  useEffect(() => {
    // If they already have a live session cookie/token, eject them back to dashboard
    if (status === "authenticated") {
      window.location.replace(localePath(locale, "/user/account"));
    }
    // Check if they came from the signup portal successfully
    if (typeof window !== "undefined") {
      setIsSuccessBanner(new URLSearchParams(window.location.search).get("registered") === "true");
    }
  }, [status, locale]);

  if (status === "loading" || status === "authenticated") {
    return (
      <div className="flex justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="not-content fa-auth-login-centered space-y-4">
      {loginError && (
        <div
          role="alert"
          className="max-w-md mx-auto p-3 text-sm text-destructive bg-destructive/10 border border-destructive rounded-md text-center"
        >
          <p className="font-bold">{t.auth.callback.failureTitle}</p>
          <p className="mt-1">{loginErrorMessages[loginError]}</p>
        </div>
      )}
      {isSuccessBanner && (
        <div className="max-w-md mx-auto p-3 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md text-center font-medium">
          {t.auth.login.registered}
        </div>
      )}
      <LoginForm
        errorMessage={t.auth.login.invalidCredentials}
        loginTitle={t.auth.login.title}
        loginDescription={t.auth.login.description}
        userLabel={t.auth.login.username}
        usernamePlaceholder={t.auth.login.usernamePlaceholder}
        passwordLabel={t.auth.login.password}
        signInButtonText={t.auth.login.submit}
        signinWithGoogleButtonText={t.auth.login.google}
        continueWithText={t.auth.login.continueWith}
        providerUnavailableText={t.auth.login.providerUnavailable}
        signinLabel={t.auth.login.signingIn}
        orText={t.auth.login.or}
        googleUnavailableText={t.auth.login.googleUnavailable}
      />
    </div>
  );
}

type LoginPageAppProps = {
  locale: Locale;
};

export default function LoginPageApp(props: LoginPageAppProps) {
  return (
    <AuthProvider>
      <LoginShield locale={props.locale} />
    </AuthProvider>
  );
}
