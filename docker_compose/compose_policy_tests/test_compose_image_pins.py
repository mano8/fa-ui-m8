"""Static compose-policy tests for image pinning (item 4.1).

These tests parse the YAML files directly — no running Docker required.

Policy (both stacks):
  - No bare image names (no tag at all).
  - No mutable :latest tags in any service.
  - Previously-bare images now resolve to their expected pinned prefixes.

Previously unpinned images and their required pins (both stacks):
  alpine                 → alpine:3.21.3
  chrislusf/seaweedfs    → chrislusf/seaweedfs:4.45
  amazon/aws-cli         → amazon/aws-cli:2.36.40

Previously :latest service images now carry explicit version pins (both stacks
track the same fleet versions):
  tepochtli/fa-auth-m8       → tepochtli/fa-auth-m8:2.5.2
  tepochtli/media-service-m8 → tepochtli/media-service-m8:4.0.0
  tepochtli/media-worker-m8  → tepochtli/media-worker-m8:1.0.7
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

_COMPOSE_DIR = Path(__file__).parent.parent
_HARDENED = _COMPOSE_DIR / "hardened_ui_m8" / "docker-compose.yml"
_DEV = _COMPOSE_DIR / "dev_ui_m8" / "docker-compose.yml"

# Images that were previously bare/latest; key = image prefix, value = expected pinned tag/prefix.
# Use prefix matching so release-tag formats (RELEASE.…) don't need to be re-asserted char-by-char.
_PREVIOUSLY_BARE = {
    "alpine": "alpine:3.21.3",
    "chrislusf/seaweedfs": "chrislusf/seaweedfs:4.45",
    "amazon/aws-cli": "amazon/aws-cli:2.36.40",
}
_PREVIOUSLY_LATEST = {
    # Tracks the pin the stacks actually carry: the JTI-status v2 issuer floor is
    # fa-auth-m8 2.0.0, and the stacks are pinned to 2.5.2 - 2.1.0 shipped the
    # JWKS kid/key-binding fixes (audit J1-J4), 2.2.0 realigns the issuer onto
    # auth-sdk-m8 3.2.0 (the consumer half of J3), 2.2.1 makes the bundled
    # init-keys.sh verify the kid binding on a keys-exist rerun (W3.1),
    # 2.2.3 carries the patch layer, the aligned lock and the UTC session
    # clock (B23, B29, B30), 2.2.4 moves onto auth-sdk-m8 3.2.2 with the
    # shipped-lock CVE fixes, 2.2.5 moves onto auth-sdk-m8 3.2.3 /
    # fastapi-m8 4.6.2 with redis 8, 2.3.0 moves onto auth-sdk-m8 3.3.0
    # (two-secret PRIVATE_API_CONSUMERS rotation overlap), 2.4.0 is the
    # account-security release (Wave 1 of the account-lifecycle plan), 2.5.0
    # the OAuth release (S1FA, C4: provider-neutral sign-in and the
    # 47ba271c0e92 migration), 2.5.1 answers 422, not 500, to a password
    # over 72 UTF-8 bytes (red-team R20), and 2.5.2 sends a cancelled provider
    # sign-in back to #auth_error instead of a 422 (D-X13-3).
    # media-service-m8 3.0.0 and media-worker-m8 1.0.0 (Wave 7 recut, was
    # 2.3.0/0.5.0) fold the object-storage backend migration's Waves 1-4
    # (T26-changelog-release) plus the Wave 7 legacy-shim removal and SDK
    # floor bump (T33-T37); media-service-m8 3.0.1 is the hard-purge FK fix
    # found by the Wave 8 live run (T31-operator-closeout), 3.0.2 /
    # media-worker-m8 1.0.2 carry the same B23/B29/B30 releases, and 3.0.3 /
    # media-worker-m8 1.0.3 carry the fastapi-m8 4.6.1 / media-sdk-m8 1.0.2
    # cascade and the shipped-lock CVE fixes, 3.0.4 moves onto
    # fastapi-m8 4.6.2 / auth-sdk-m8 3.2.3, 3.0.5 onto fastapi-m8 4.7.0 /
    # auth-sdk-m8 3.3.0, and 3.0.6 pins fa-auth-m8 2.4.0 in its own stacks
    # (the fa-auth-m8 2.4.0 cascade; its package moves only __version__).
    # 4.0.0 is the packaged-migration major (T36, T36a, T36c, T36d): nothing is
    # generated at boot, MEDIA_WEBHOOK_ALLOWED_INTERNAL_HOSTS entries are
    # name:port, and an unset or Mysql SELECTED_DB stops start-up.
    # media-worker-m8 1.0.4 / 1.0.5 carry the pushed-digest release pipeline
    # and imgtools_m8 2.2.0, 1.0.6 reads *_FILE secrets (media plan T36g), and
    # 1.0.7 keeps configuration values out of settings errors; none changes
    # a job payload, a task or an environment key.
    # All three tags were published and read back from Docker Hub
    # (2026-12-15 for media-worker-m8 1.0.7, 2026-12-16 for media-service-m8
    # 4.0.0, 2026-12-17 for fa-auth-m8 2.5.2) before they were pinned here.
    # fa-auth-m8 2.5.2 sends a cancelled provider sign-in back to #auth_error
    # instead of a 422 (D-X13-3); no migration, no environment key.
    "tepochtli/fa-auth-m8": "tepochtli/fa-auth-m8:2.5.2",
    "tepochtli/media-service-m8": "tepochtli/media-service-m8:4.0.0",
    "tepochtli/media-worker-m8": "tepochtli/media-worker-m8:1.0.7",
}


def _load(path: Path) -> dict:
    return yaml.safe_load(path.read_text())


def _all_images(compose: dict) -> dict[str, str]:
    """Return {service_name: image} for every service that declares an image."""
    return {
        name: svc["image"]
        for name, svc in compose.get("services", {}).items()
        if "image" in svc
    }


# ---------------------------------------------------------------------------
# Shared helpers used by both stacks
# ---------------------------------------------------------------------------


def _assert_no_bare_images(compose: dict, stack_label: str) -> None:
    for service, image in _all_images(compose).items():
        # A bare image has no colon (no tag) — e.g. "alpine" or "chrislusf/seaweedfs".
        assert ":" in image, (
            f"{stack_label}:{service} uses bare image '{image}' (no tag) — "
            "pin it to an explicit version or digest."
        )


def _assert_no_latest(compose: dict, stack_label: str) -> None:
    for service, image in _all_images(compose).items():
        assert not image.endswith(":latest"), (
            f"{stack_label}:{service} uses mutable ':latest' tag (image={image!r}) — "
            "pin to an explicit version or digest."
        )


# ---------------------------------------------------------------------------
# hardened_ui_m8
# ---------------------------------------------------------------------------


class TestHardenedImagePins:
    def test_no_bare_image_names(self):
        _assert_no_bare_images(_load(_HARDENED), "hardened_ui_m8")

    def test_no_latest_tags(self):
        _assert_no_latest(_load(_HARDENED), "hardened_ui_m8")

    @pytest.mark.parametrize("prefix,expected", list(_PREVIOUSLY_BARE.items()))
    def test_previously_bare_images_are_pinned(self, prefix: str, expected: str):
        images = _all_images(_load(_HARDENED))
        matched = {s: img for s, img in images.items() if img.startswith(prefix + ":")}
        assert matched, f"hardened_ui_m8: no service found with image prefix '{prefix}'"
        for service, image in matched.items():
            assert image == expected, (
                f"hardened_ui_m8:{service} image is '{image}', expected '{expected}'"
            )

    @pytest.mark.parametrize("prefix,expected", list(_PREVIOUSLY_LATEST.items()))
    def test_previously_latest_images_are_pinned(self, prefix: str, expected: str):
        images = _all_images(_load(_HARDENED))
        matched = {s: img for s, img in images.items() if img.startswith(prefix + ":")}
        assert matched, f"hardened_ui_m8: no service found with image prefix '{prefix}'"
        for service, image in matched.items():
            assert image == expected, (
                f"hardened_ui_m8:{service} image is '{image}', expected '{expected}'"
            )


# ---------------------------------------------------------------------------
# dev_ui_m8
# ---------------------------------------------------------------------------


class TestDevImagePins:
    def test_no_bare_image_names(self):
        _assert_no_bare_images(_load(_DEV), "dev_ui_m8")

    def test_no_latest_tags(self):
        _assert_no_latest(_load(_DEV), "dev_ui_m8")

    @pytest.mark.parametrize("prefix,expected", list(_PREVIOUSLY_BARE.items()))
    def test_previously_bare_images_are_pinned(self, prefix: str, expected: str):
        images = _all_images(_load(_DEV))
        matched = {s: img for s, img in images.items() if img.startswith(prefix + ":")}
        assert matched, f"dev_ui_m8: no service found with image prefix '{prefix}'"
        for service, image in matched.items():
            assert image == expected, (
                f"dev_ui_m8:{service} image is '{image}', expected '{expected}'"
            )

    @pytest.mark.parametrize("prefix,expected", list(_PREVIOUSLY_LATEST.items()))
    def test_previously_latest_images_are_pinned(self, prefix: str, expected: str):
        images = _all_images(_load(_DEV))
        matched = {s: img for s, img in images.items() if img.startswith(prefix + ":")}
        assert matched, f"dev_ui_m8: no service found with image prefix '{prefix}'"
        for service, image in matched.items():
            assert image == expected, (
                f"dev_ui_m8:{service} image is '{image}', expected '{expected}'"
            )
