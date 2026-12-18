# Changelog

All notable changes to `fa-ui-m8` are documented here.

This project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
`fa-ui-m8` has never been published to a registry — `v0.1.0` is a git tag
only, not a release artifact — so this file starts with a single initial
entry rather than a per-release history.

## [Unreleased]

### Added

- **Sign-in offers every OAuth provider the auth service enables** (`C4`).
  The sign-in page reads `oauth_providers` from the auth service's `/meta`
  and renders one button per provider. Google keeps the shared form's
  button and its `/google-api/login-url/` path. Any other provider starts on
  `/oauth/{provider}/login-url/` (fa-auth-m8 2.5.0+). A service that
  publishes no list, or a `/meta` that fails, offers Google alone, as
  before. `PUBLIC_AUTH_GOOGLE_ENABLED=false` still hides Google, and the
  redirect-target policy now gates every provider
  (`isOAuthLoginAvailable`). The callback page is provider-neutral:
  `useOAuthLogin` replaces `useGoogleLogin`, the one-time `auth_code` is
  redeemed the same way whatever the provider, and the service's
  `google_signin_failed` / `oauth_signin_failed` codes show one translated
  message. This works with the published `@mano8/astro-auth-m8` 2.7.5.
  `src/lib/oauthProviders.ts` is in the 100% coverage gate, and
  `oauth-provider-neutral.test.tsx` proves the flow with a test provider.

- **A lock that does not pin every package fails the build**
  (`B34-npm-lock-integrity-guard`, finding `G34`(b)).
  `app/scripts/verify-lock-integrity.mjs` (`npm run verify:lock-integrity`)
  refuses a `package-lock.json` below `lockfileVersion` 3, or one with any
  entry that lacks `integrity` or `resolved`, carries a non-`sha512` hash,
  resolves outside `https://registry.npmjs.org/`, or is a link or `file:`
  source, and names every offending key. `npm ci` installs an entry with no
  `integrity` without checking a hash and says nothing, which is how `G33`
  went unseen. CI runs it before `npm ci` in every job that installs, and
  `docker/Dockerfile` runs it before the image's `npm ci`, so an unpinned
  lock builds no image even locally (a compose-policy test holds that order).
  `app/tests/lock-integrity.test.ts` proves each refusal against a fixture lock
  and asserts this repository's own lock passes. The script is
  dependency-free and byte-identical in the fleet's six npm repositories.
  It read red on 909 entries of `app/package-lock.json` until `B33`
  (below) restored them.
- **A tree that breaks a declared range fails the build.**
  `app/scripts/verify-dependency-compat.mjs`
  (`npm run verify:dependency-compat`) reads `npm ls --all --json --long`
  with peer edges forced on. It names every installed package outside a
  range declared on it, and every missing required dependency or peer that a
  required edge reaches. `app/.npmrc` keeps `legacy-peer-deps=true`, now
  byte-identical fleet-wide and documented, so Dependabot never drops an
  update over a peer conflict. `legacy-peer-deps` had also switched off
  npm's own check, which is how Dependabot #36 (a parser behind its ESLint
  plugin), #39 (`react-dom` ahead of `react`) and #40 (`@astrojs/react` 7
  against the plugins' `^6` peer) reached this repository with CI green.
  Run on `main`, the gate named three more: `lucide-react` 1.45 against
  `@mano8/astro-ui-m8`'s exact `1.28.0` peer (the reason the old `.npmrc`
  gave), `@astrojs/markdown-remark` 7.2 against astro 7.3's `^7.3.0` peer
  (Starlight 0.41's), and `ajv-formats`. CI runs it after `npm ci`, and
  `app/tests/dependency-compat.test.ts` runs it again on the real tree. The
  script and test are byte-identical with the five `@mano8` packages.
  `app/dependency-compat.waivers.json` excuses the one edge that is not a
  defect: `ajv-formats` is an optional peer of `@hookform/resolvers`'s ajv
  resolver, which `src/` never imports (it uses `/zod`).

### Security

- **`css-what` `7.0.0` → `8.1.0`** in the app, through an npm `overrides`
  entry (`"css-what": "^8.1.0"`). It closes
  [GHSA-4x64-245j-54h4](https://github.com/advisories/GHSA-4x64-245j-54h4),
  [GHSA-2xp8-p559-r942](https://github.com/advisories/GHSA-2xp8-p559-r942) and
  [GHSA-9j36-46c5-8qff](https://github.com/advisories/GHSA-9j36-46c5-8qff)
  (moderate), which reached the lock through `astro` → `svgo` →
  `css-select`. `svgo` `4.1.0`, its latest release, still asks for `^7.0.0`,
  so only an override reaches the fix. `8.x` has the same ESM API and drops
  only the CommonJS build, which neither consumer loads. The four plugins
  carry the same override for their own trees; npm ignores a dependency's
  `overrides`, so the app needs its own.

- **The app lock clears every npm advisory.** `main`'s lock failed CI's
  `npm audit --audit-level=high` with 33 advisories (2 critical, 12 high),
  among them vite, ws and zod. `npm audit fix` (no `--force`) on top of the
  Dependabot updates above leaves `npm audit` at 0.
- **The runtime image's static server installs from a hash-pinned lock**
  (`B38-static-server-lock`, finding `G37`). The server stage ran
  `npm install sirv-cli@3.0.1`, which pins one package: its eight direct
  dependencies are caret ranges (`sirv` is `^3.0.0`, with its own), so the
  thirteen packages that serve the production UI were re-resolved on every
  build, with no lock for `B34`'s guard to read. `docker/static-server/`
  now holds that tree as a `package.json` (`sirv-cli` `3.0.1`, exact) and a
  `package-lock.json` pinning all thirteen by sha512; the server stage copies
  both, runs the lock guard, then `npm ci --ignore-scripts`. CI's Security
  job guards and audits the lock, Dependabot watches the directory, and two
  compose-policy tests hold the stage's order (both read red on the old
  Dockerfile). The image built from this commit carries exactly the lock's
  thirteen versions, and still ships no npm.
- **The UI image installs a verified dependency graph again**
  (`B33-npm-lock-integrity-repair`, finding `G33`). 909 of the 1,084
  entries in `app/package-lock.json`, 517 of them production packages, had
  no `integrity` and no `resolved` since `da40e03`, so the image's `npm ci`
  installed them without checking a hash. Each is filled from the npm
  registry's record of its exact version: no version moves, a clean `npm ci`
  verifies all 1,084 hashes, a following `npm install` leaves the lock
  byte-identical, and the image built from this lock carries the same five
  `@mano8` versions.

### Changed

- **Every sign-in failure is shown on the login page.** The OAuth callback
  page no longer shows an error page of its own. On any failure it sends the
  browser back to `/<locale>/auth/login#auth_error=<code>`, and the login page
  shows the translated message in an alert above the form, where the user can
  try again. The fragment is then dropped, so a reload shows the form alone.
  - **Codes:** `signin_failed` is used for the issuer's
    `<provider>_signin_failed` (a refused account, a cancelled consent) and
    for any provider error such as `access_denied`. `exchange_failed` is a
    failed code exchange. `missing_code` is a callback with no code.
  - **No echo:** only these codes travel, never the issuer's or a
    provider's text. An unknown value reads as `signin_failed`, and a
    fragment never reaches a server log.
  - **Wording:** the two technical messages are reworded in en, es and fr
    ("Sign-in could not be completed…", "The sign-in response was
    incomplete…"). The unused `returnToLogin` string is removed.
  - **Code:** `readLoginError` and `loginErrorHash` in
    `src/lib/oauthProviders.ts` replace `isSigninFailureCode`, under the 100%
    coverage gate.

- **`tepochtli/fa-auth-m8` `2.4.0` → `2.5.2` and
  `tepochtli/media-service-m8` `3.0.6` → `4.0.0`** in `dev_ui_m8` and
  `hardened_ui_m8` (the production overlay's auth pin included), in
  `compose_policy_tests/test_compose_image_pins.py` and in both stack
  READMEs, whose `media_service` row now names the pinned image instead of
  a local build. Account-lifecycle plan `RO` step 5; media-documents plan
  `T36f` item 3. Both tags were published and read back before this pin.
  - `fa-auth-m8` `2.5.0` is the OAuth release (`S1FA`, `C4`), `2.5.1`
    answers `422`, not `500`, to a password over 72 UTF-8 bytes (red-team
    `R20`), and `2.5.2` sends a cancelled or failed provider sign-in back to
    the client's `#auth_error` instead of a `422` (`D-X13-3`,
    fa-auth-m8#161; no migration). Both stacks'
    `shared_migrations/auth_user/versions/` gain `v2.5.1`'s `47ba271c0e92`
    revision (C4: provider ids open, one OAuth subject per provider); the
    other seven files are byte-identical to the tag, and `v2.5.2`'s chain is
    the same as `v2.5.1`'s. `test_compose_migration_heads.py` records the
    `2.5.2` head.
  - `media-service-m8` `4.0.0` applies only its packaged migration chain
    (`T36`, branch `pkg`), so nothing is generated at boot. A stack that
    booted 3.0.x keeps its autogenerated root, and after the first start
    `alembic_version_media` holds that root and `0001_pkg_baseline`.
    **Back up the media database first**: see `hardened_ui_m8/README.md`
    and `media-service-m8`'s `DATA_MIGRATION_RUNBOOK.md` §10. The overlay
    and README migration notes no longer describe 3.0.6.
  - **Breaking (configuration), from `media-service-m8` 4.0.0:**
    `MEDIA_WEBHOOK_ALLOWED_INTERNAL_HOSTS` entries are `name:port` (a bare
    name covers only port 80/443). The commented example in every
    `media.env*.example`, `dev_local_full_ui_m8`'s included, now reads
    `["media_worker:8000"]`. An unset or `Mysql` `SELECTED_DB` stops
    start-up; the templates already set `Postgres`.

- **The app runs the plugin releases that track these services** (execution
  order `X14`, layer 4). `app/package.json` floors:
  - `@mano8/astro-auth-m8` `^2.7.5` → `^2.8.0`, which tracks `fa-auth-m8`
    `2.5.2` and isolates identities across sign-in, sign-out and other tabs
    (`U0`), and sends a bearer on logout (astro-auth-m8#50);
  - the optional `@mano8/astro-media-m8` `^2.3.5` → `^2.4.0`, whose gate
    admits `media-service-m8` `4.0.0` (it refused it before);
  - `@mano8/astro-prompt-m8` `^2.2.5` → `^2.2.6` (tested `prompt-engine-m8`
    `2.2.6`);
  - `@mano8/astro-reparto-m8` `^2.3.5` → `^2.3.6` (tested
    `reparto-docente-m8` `2.2.7`).

  Each is npm `latest` with provenance, its `gitHead` is its tag, and its
  tarball's `integrity` matches the registry. The lock moves those four
  packages and `css-what` (below).

- **`tepochtli/media-worker-m8` `1.0.3` → `1.0.7`** in `dev_ui_m8` and
  `hardened_ui_m8`, and in `compose_policy_tests/test_compose_image_pins.py`.
  - `1.0.4` and `1.0.5` carry the pushed-digest release pipeline and
    `imgtools_m8` 2.2.0, which fixes PNG variants of 32-bit integer images
    under Pillow 13.
  - `1.0.6` reads `*_FILE` secrets (media-documents plan `T36g`).
  - `1.0.7` keeps configuration values out of settings errors.

  None of them changes a job payload, a task or an environment key, so the
  stacks' `worker.env.example` templates are unchanged.

- **`fa-auth-m8` 2.4.0 cascade: stacks, plugin floors, proxy trust and env
  templates.**
  - **Image pins.** `dev_ui_m8` and `hardened_ui_m8` (base and production)
    pin `tepochtli/fa-auth-m8:2.4.0`, the account-security release, and
    `tepochtli/media-service-m8:3.0.6`. Both were published and read back
    from Docker Hub on 2026-12-07, with in-container `__version__` equal to
    the tag. The stack READMEs and `test_compose_image_pins.py` follow.
  - **App floors.** `app/` floors every plugin on the release that tracks
    those servers:
    - `@mano8/astro-auth-m8` `^2.7.4` → `^2.7.5`, which tracks `fa-auth-m8`
      2.4.0;
    - the optional `@mano8/astro-media-m8` `^2.3.3` → `^2.3.5`;
    - `@mano8/astro-prompt-m8` `^2.2.3` → `^2.2.5`;
    - `@mano8/astro-reparto-m8` `^2.3.3` → `^2.3.5`.

    Each is npm `latest` with provenance, and its tarball's `integrity`
    matches the registry. The lock moves those four packages.
  - **Proxy trust.** Every stack pins Traefik to `172.16.0.2` on its app
    network. An `ip_range` of `172.16.1.0/24` keeps that address out of
    dynamic allocation. Each `auth.env*` template sets
    `TRUSTED_PROXY_IPS=172.16.0.2/32`.
    - Before this, the issuer trusted forwarded headers from the default
      `172.16.0.0/12`, so any sibling container could forge
      `X-Forwarded-For` and get a fresh per-IP login budget.
    - An existing real `auth.env` keeps working without the line, because
      the default still includes Traefik. Add the line to close the gap.
  - **Env templates.**
    - The local Google callback examples use the issuer's `/user` prefix.
      `fa-auth-m8` 2.4.0 requires `GOOGLE_OAUTH_REDIRECT_URI` whenever
      Google is enabled.
    - Every stack env template carries, commented, each setting that its
      service's own templates document. While a line stays commented, the
      service default applies.

- **`auth-sdk-m8` 3.3.0 cascade: stacks, app floor and env templates.**
  `dev_ui_m8` and `hardened_ui_m8` (base and production) pin
  `tepochtli/fa-auth-m8:2.3.0` and `tepochtli/media-service-m8:3.0.5`, both
  published and read back from Docker Hub on 2026-12-06 (in-container
  `__version__` equal to the tag, on `fastapi-m8` 4.7.0 / `auth-sdk-m8`
  3.3.0); the stack READMEs and `test_compose_image_pins.py` follow.
  `app/` raises `@mano8/astro-auth-m8` `^2.7.3` → `^2.7.4` (npm `latest`,
  provenance attached), and the lock moves that one package. Every stack env
  template was audited by key name against the released settings
  (`fa-auth-m8` 2.3.0, `media-service-m8` 3.0.5, `prompt-engine-m8` 2.2.3,
  `reparto-docente-m8` 2.2.4, `media-worker-m8` 1.0.3): no unknown key and
  no missing required key.
- **The production issuer template boots.** `hardened_ui_m8/
  auth.env.production.example` sets `ENVIRONMENT=production` and
  `STRICT_PRODUCTION_MODE=true` but listed no `PRIVATE_API_CONSUMERS`, so the
  issuer refused to start (`fa-auth-m8` requires the per-consumer registry in
  production). It now registers `media-service` with a single-quoted
  `sha256$` digest placeholder (Compose would otherwise interpolate the `$`),
  names the Docker-secret `PRIVATE_API_CONSUMERS_FILE` form as preferred, and
  the README checklist lists the key. `media.env.production.example` now
  says its `PRIVATE_API_SECRET` is the plaintext of that entry, not a copy
  of the issuer's own `PRIVATE_API_SECRET`.
- The auth templates document `fa-auth-m8` 2.3.0's two-secret rotation of
  `PRIVATE_API_CONSUMERS` (no `401`/`503` window).

- **The app runs the 2026-12 `@mano8` plugin releases.** `app/package.json`
  floors move to the newest published versions, each read back as npm
  `latest` with provenance on 2026-12-06, in the order they were released:
  `@mano8/astro-ui-m8` `^1.5.3` → `^1.5.4`, `@mano8/astro-auth-m8` `^2.7.2`
  → `^2.7.3`, then `@mano8/astro-media-m8` `^2.3.2` → `^2.3.3`,
  `@mano8/astro-prompt-m8` `^2.2.2` → `^2.2.3` and `@mano8/astro-reparto-m8`
  `^2.3.2` → `^2.3.3`. Each clears its own npm advisories and moves to the
  Node 26 baseline; the service plugins test against `media-service-m8`
  `3.0.4` (the version these stacks pin), `prompt-engine-m8` `2.2.2` and
  `reparto-docente-m8` `2.2.3`. The lock moves those five packages only.
- **Both stacks pin the fleet's 2026-12 service releases.** `dev_ui_m8` and
  `hardened_ui_m8` (compose, production overlay and `README.md`) and
  `compose_policy_tests/test_compose_image_pins.py` move
  `tepochtli/fa-auth-m8` `2.2.3` → `2.2.4`, `tepochtli/media-service-m8`
  `3.0.2` → `3.0.3` and `tepochtli/media-worker-m8` `1.0.2` → `1.0.3`. Each
  tag was published and read back from Docker Hub before it was pinned:
  - fa-auth-m8 `2.2.4` on 2026-12-01: auth-sdk-m8 `3.2.2`.
  - media-service-m8 `3.0.3` on 2026-12-03: fastapi-m8 `4.6.1`,
    auth-sdk-m8 `3.2.2`, media-sdk-m8 `1.0.2`.
  - media-worker-m8 `1.0.3` on 2026-12-03: media-sdk-m8 `1.0.2`,
    imgtools_m8 `2.1.4`.

  All three carry shipped-lock CVE fixes (PyJWT, certifi and urllib3, among
  others). No env key changes.

  Then `tepochtli/fa-auth-m8` `2.2.4` → `2.2.5` (`auth-sdk-m8` 3.2.3,
  `redis` 8.2.0), published and read back on 2026-12-06: in-container
  `__version__` and `/meta` version `2.2.5`, contract `2.0`. No env key
  changes.

  Then `tepochtli/media-service-m8` `3.0.3` → `3.0.4` (fastapi-m8 `4.6.2`,
  auth-sdk-m8 `3.2.3`), published and read back on 2026-12-06: in-container
  `__version__` `3.0.4`. No env key changes.
- **CI, the images and the app move to the Node 26 LTS baseline.** The
  Quality, Plugin composition and Security jobs and coverage upload run on
  Node `26.14.0`; the test matrix is `22.23.4`, `24.x` and `26.14.0`.
  `app/package.json` `engines.node` moves `>=22.18.0` → `>=22.23.4`, the
  floor astro 7.4 declares. `docker/Dockerfile` and `docker/Dockerfile.dev`
  move to the current `node:26-trixie` / `node:26-trixie-slim` digests, both
  Node `26.14.0`. `actions/setup-node` 7.1.0, `actions/setup-python` 7.1.0 and
  `actions/upload-artifact` 7.0.2 (Dependabot #56–#59).
- **App dependencies take the open Dependabot updates that the fleet
  accepts.** astro `^7.4.14`, zod `^4.6.7`, shadcn `^4.24.1`, vitest and
  `@vitest/coverage-v8` `^5.1.2` (moved together), happy-dom `^21.0.4`, and
  the lock-only moves of #43, #49–#51, #54, #55 and #60–#64. The newer shadcn
  no longer pulls `@modelcontextprotocol/sdk`, so `hono`,
  `@hono/node-server`, `proxy-addr` and `ajv-formats` leave the tree, and the
  `ajv-formats` waiver in `app/dependency-compat.waivers.json` is removed
  (the gate refuses a waiver that matches nothing). `@tanstack/react-table`
  stays on 8 (#44 is not taken): `@mano8/astro-ui-m8` peers `^8.21.3`.
- **The app runs `@astrojs/react` 7, Starlight 0.42 and React 19.3 on the
  plugin releases that admit them.** The `app/package.json` floors move to
  the newest published versions, each read back as npm `latest`:
  `@mano8/astro-ui-m8` `^1.5.2` → `^1.5.3` (its `lucide-react` peer is now
  `^1.28.0`) and `@mano8/astro-auth-m8` `^2.7.1` → `^2.7.2`. The optional
  `@mano8/astro-media-m8` moves `^2.3.1` → `^2.3.2`, `@mano8/astro-prompt-m8`
  `^2.2.1` → `^2.2.2` and `@mano8/astro-reparto-m8` `^2.3.1` → `^2.3.2`.
  All four plugins now accept `@astrojs/react` `^6.0.1 || ^7.0.0` and
  Starlight `^0.41.3 || ^0.42.0`. With them, `@astrojs/react` `^6.0.1` →
  `^7.0.0` (Dependabot #40) and `@astrojs/starlight` `^0.41.3` → `^0.42.4`.
  Starlight 0.42 is the line built for astro 7.3, and its breaking changes
  (mobile-menu markup, `tagline`) touch neither overridden component
  (`SocialIcons`, `Sidebar`). `react` / `react-dom` / `@types/react` /
  `@types/react-dom` move to `^19.3.0` (Dependabot #39 with the `react` half
  it lacked). `vite` and its override `^8.0.13` → `^8.3.0`, the floor
  `@astrojs/react` 7 requires: the override had held the tree on 8.2.0 and,
  because npm reports an overridden edge as satisfied, the gate could not
  see it. One `vite` (8.3.1) still serves the whole tree. Each `@mano8`
  lock entry's `integrity` equals the registry's.
- **The app runs the plugin releases that ship their changelogs**
  (`B39-astro-ui-changelog-release`, finding `G38`). `@mano8/astro-ui-m8`
  `1.5.2` is the first release of the shared UI package whose tarball
  carries `CHANGELOG.md`, and the four plugins patch-released to track it.
  The `app/package.json` floors move to the newest published versions:
  `@mano8/astro-auth-m8` `^2.7.0` → `^2.7.1`, `@mano8/astro-ui-m8`
  `^1.5.1` → `^1.5.2`, and the optional `@mano8/astro-media-m8` `^2.3.0` →
  `^2.3.1`, `@mano8/astro-prompt-m8` `^2.2.0` → `^2.2.1` and
  `@mano8/astro-reparto-m8` `^2.3.0` → `^2.3.1`. The lock moves those five
  entries, each `integrity` equal to the registry's. No plugin changed a
  contract, a service range or a tested service version.
- **Both stacks pin the fleet's pending service releases**
  (`B32-pre-publish-pin-alignment`). `dev_ui_m8` and `hardened_ui_m8`
  (compose, production overlay and `README.md`) and
  `compose_policy_tests/test_compose_image_pins.py` move
  `tepochtli/fa-auth-m8` `2.2.1` → `2.2.3`, `tepochtli/media-service-m8`
  `3.0.1` → `3.0.2` and `tepochtli/media-worker-m8` `1.0.0` → `1.0.2`. All
  three were pinned ahead of their publish, and all three have been
  published and read back since (2026-09-26), so both stacks pull. The plugin
  dependency floors moved in a separate change (below), once npm could lock
  them.
- **The app runs the plugin releases that track the published services**
  (`B31-plugin-tracking-tail`). The `app/package.json` floors move to the
  newest published versions: `@mano8/astro-auth-m8` `^2.6.0` → `^2.7.0`,
  `@mano8/astro-media-m8` `^2.2.0` → `^2.3.0`, `@mano8/astro-prompt-m8`
  `^2.1.0` → `^2.2.0` and `@mano8/astro-reparto-m8` `^2.2.0` → `^2.3.0`.
  `@mano8/astro-ui-m8` stays `^1.5.1`. Each plugin's tested service version
  is now the published service release: `fa-auth-m8` `2.2.3` and
  `media-service-m8` `3.0.2` (the images these stacks pin),
  `prompt-engine-m8` `2.2.1` and `reparto-docente-m8` `2.2.2`. No plugin's
  contract or service range moved.
  `app/package-lock.json` was regenerated with `npm install`, and its only
  changes are those five `@mano8` entries.

### Fixed

- **A refused OAuth sign-in shows the sign-in-failed message**
  ([#92](https://github.com/mano8/fa-ui-m8/issues/92)). `fa-auth-m8`
  returns a refusal to the callback page as `#auth_error=<code>`, but
  `readOAuthCallback` read only `error` and `error_description`. The page
  therefore showed "Authorization execution code is missing from response
  parameters." instead of the translated `signinFailed` message. It now reads
  `auth_error` first. The test sends the fragment the service sends, and a
  provider's own `#error=` is still shown. Found by the live Google run on
  `fa-auth-m8` 2.5.1.

- **`dev_ui_m8` and `hardened_ui_m8` boot on a fresh database again**
  ([#82](https://github.com/mano8/fa-ui-m8/issues/82)). Their
  `shared_migrations/` held only the June initial revisions, so
  `fa-auth-m8` 2.4.0 crash-looped on `auth_user.auth_generation` and
  `media-service-m8` 3.0.6 answered 500 on `app_upload_session.category_ids`.
  - `auth_user/versions/` now holds `fa-auth-m8` v2.4.0's released
    `postgres_m8` chain (head `93244e0ecfbf`). `fa-auth-m8` 2.5.0 extends
    the same chain.
  - The stale `m8_app/versions/` revision is gone: 3.0.6 copied it into
    `media/versions/` instead of autogenerating from its models. Nothing
    media-side is committed any more.
  - `compose_policy_tests/test_compose_migration_heads.py` fails when the
    committed auth head does not match the pinned fa-auth tag, so a repin
    cannot leave the tree behind.

  A dev database created on the old revisions must be reset
  (`bash init.sh --reset-db`).
- **`/user/health` is routed publicly**
  ([#83](https://github.com/mano8/fa-ui-m8/issues/83)), the auth twin of
  `/media/health` in #81 (item 9.4 Design B). The ungated body of the
  pinned `fa-auth-m8` 2.4.0 is the constant `{"status": "ok"}`, and the
  detail stays gated by `HEALTH_DETAIL_CREDENTIAL`, failing closed.
  `/user/metrics` and `/user/private` stay excluded in all three Traefik
  configs. The production policy test, the SECURITY CONTRACT comments and
  the hardened README follow. `security-tests-m8` F3-01 expects this.
- **The live-test templates no longer list `/v1/objects` as protected**
  ([#84](https://github.com/mano8/fa-ui-m8/issues/84)). An anonymous list
  is public by design (media A16) and returns only `PUBLIC` objects, so
  `test_no_token_rejected[media-/v1/objects]` was a false positive. The
  other entries were rechecked against `media-service-m8` 3.0.6: each needs
  a reader, writer or superuser token.
- **`storage` and `grafana` start on a first `up` on Linux**
  ([#85](https://github.com/mano8/fa-ui-m8/issues/85)). Docker created
  `seaweedfs/data` and `grafana/data` as `root:root`, so SeaweedFS (uid
  1000) and Grafana (uid 472) could not write them.
  - The one-shot `storage-data-init` and `grafana-init` services hand the
    directories to their owners first, with `CHOWN`, `FOWNER` and
    `DAC_OVERRIDE` only, no network and a read-only root.
  - Both are in `dev_ui_m8` and `hardened_ui_m8`. `dev_local_full_ui_m8`
    gains `storage-data-init`.
  - `grafana` now waits for its existing `grafana-init`, which it raced
    before.

## [0.1.0] - 2026-07-12

Initial version. Astro 7 + Starlight static-first front end for the M8
platform, composing optional backend features as feature-flagged plugins.

### Added

- Astro + Starlight app scaffold, with English/French/Spanish localization
  (`/en`, `/fr`, `/es`) and docs/portfolio content routes.
- `@mano8/astro-auth-m8` wired in as the one required plugin: login,
  sessions, profile, API keys, admin users, and OAuth redirect-prefix
  pinning with fail-closed validation.
- Optional, feature-flagged plugin composition for media
  (`@mano8/astro-media-m8`), prompt (`@mano8/astro-prompt-m8`), and
  teaching-assignment (`@mano8/astro-reparto-m8`) — each gated on its own
  `PUBLIC_*_API_BASE` env var, with a disabled plugin's routes and code kept
  out of the build entirely.
- Media browser UI, media admin landing view as a storage dashboard, and
  account dashboard landing view built from the shared `astro-ui-m8`
  registry.
- Production build-time Content-Security-Policy via Astro's `security.csp`.
- App container images and entrypoints, plus dev and hardened Docker Compose
  orchestration stacks, including public-endpoint and CORS configuration for
  browser-direct media uploads against the then-current object-storage
  backend (the now-retired MinIO, later replaced fleet-wide).
- Compose policy tests (image pins, npm audit policy) and live security
  tests.
- CI, Dependabot, editor and ignore configuration.
