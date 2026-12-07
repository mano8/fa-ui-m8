// src/hooks/auth/useOAuthProviders.ts
import { useEffect, useState } from "react";
import { getServiceMeta } from "@mano8/astro-auth-m8/api";
import { oauthProvidersFromMeta, resolveLoginProviders } from "../../lib/oauthProviders";

/**
 * The OAuth providers to offer on the sign-in page, read once from the
 * issuer's `/meta`. Empty until `/meta` answers; when it fails or lists no
 * `oauth_providers` (an older issuer), Google alone, as before.
 */
export function useOAuthProviders(locale: string): string[] {
  const [providers, setProviders] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    getServiceMeta()
      .then((meta) => oauthProvidersFromMeta(meta))
      .catch(() => null)
      .then((published) => {
        if (active) setProviders(resolveLoginProviders(published, locale));
      });
    return () => {
      active = false;
    };
  }, [locale]);

  return providers;
}
