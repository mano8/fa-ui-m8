// src/hooks/auth/useOAuthLogin.ts
import { useCallback } from "react";
import { z } from "zod";
import {
  createPkcePair,
  exchangeGoogleCode,
  getGoogleLoginUrl,
  savePkceVerifier,
  takePkceVerifier,
} from "@mano8/astro-auth-m8/api";
import { request, setToken } from "@mano8/astro-auth-m8/client";
import { getOAuthRedirect, isValidOAuthRedirect } from "../../lib/authConfig";
import { localeFromPath } from "../../lib/locale";
import { isProviderId } from "../../lib/oauthProviders";
import { useAuth } from "./useAuth";

const LoginUrlSchema = z.object({ url: z.string().url() }).strict();

/**
 * Ask the issuer for a provider's authorization URL.
 *
 * Google keeps the `/google-api/login-url/` path, which every fa-auth-m8
 * release serves; any other provider uses `/oauth/{provider}/login-url/`
 * (fa-auth-m8 2.5.0+, the only issuers that publish another provider).
 */
function requestLoginUrl(
  provider: string,
  params: { redirect_target: string; code_challenge: string },
): Promise<{ url: string }> {
  if (provider === "google") return getGoogleLoginUrl(params);
  return request({
    method: "GET",
    path: `/oauth/${provider}/login-url/`,
    query: params,
    schema: LoginUrlSchema,
    skipRefresh: true,
  });
}

/**
 * Start and complete an OAuth sign-in with any provider the issuer enables.
 *
 * `start(provider)` stores a PKCE verifier and leaves for the provider;
 * `complete(code)` redeems the issuer's one-time `auth_code` on the callback
 * page. The redeem step is the same for every provider: the code already
 * names the provider, so the callback never needs to know which one it was.
 */
export function useOAuthLogin() {
  const { refresh } = useAuth();

  const start = useCallback(async (provider: string) => {
    if (!isProviderId(provider)) {
      throw new Error(`Unknown OAuth provider: ${provider}`);
    }
    const locale = localeFromPath(window.location.pathname);
    const redirectTarget = getOAuthRedirect(locale);
    if (!isValidOAuthRedirect(redirectTarget)) {
      throw new Error("OAuth redirect target is not configured.");
    }

    const { verifier, challenge } = await createPkcePair();
    savePkceVerifier(verifier);
    const { url } = await requestLoginUrl(provider, {
      redirect_target: redirectTarget,
      code_challenge: challenge,
    });
    window.location.assign(url);
  }, []);

  const complete = useCallback(async (code: string) => {
    const verifier = takePkceVerifier();
    if (!verifier) throw new Error("OAuth flow error: Missing PKCE verifier");
    // The plugin's exchange helper posts to fa-auth-m8's exchange endpoint,
    // which redeems a code from any provider, and records the session hint.
    const data = await exchangeGoogleCode({ code, code_verifier: verifier });
    setToken(data.access_token);
    await refresh();
  }, [refresh]);

  return { start, complete };
}
