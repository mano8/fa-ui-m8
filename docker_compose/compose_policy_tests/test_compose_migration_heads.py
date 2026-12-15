"""Static policy tests: committed migration trees match the pinned images (#82).

`dev_ui_m8` and `hardened_ui_m8` bind-mount `./shared_migrations` over
`/opt/shared_migrations` in `auth_user_service` and `media_service`:

- **auth** (`shared_migrations/auth_user/versions/`): fa-auth-m8 autogenerates
  a revision only when the directory is empty; otherwise it runs
  `alembic upgrade head` on what is mounted. The stacks commit fa-auth-m8's
  released `examples/docker_compose/postgres_m8` chain for the pinned tag. A
  repin that leaves the tree behind boots the new image against an old schema
  (fa-auth-m8 2.4.0 on the June initial revision crash-looped on
  `auth_user.auth_generation`). `_AUTH_HEAD_BY_PIN` records the head of that
  chain per tag, so a repin fails here until the tree and the table move with
  it.
- **media**: nothing is committed. media-service-m8 3.0.x autogenerates its
  revision from its own models when `media/versions/` is empty, but first
  copies any `media_service` revision it finds in the legacy `m8_app/versions/`.
  A stale committed `m8_app` revision was copied in and left
  `app_upload_session.category_ids` missing. 4.0.0 applies a packaged chain
  and only imports a legacy root, so the legacy tree must stay absent.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

_COMPOSE_DIR = Path(__file__).parent.parent
_STACKS = ("dev_ui_m8", "hardened_ui_m8")

# Head of fa-auth-m8's postgres_m8 example chain at each released tag. Read it
# with: git -C fa-auth-m8 ls-tree --name-only vX.Y.Z \
#   examples/docker_compose/postgres_m8/shared_migrations/auth_user/versions/
# then copy those files into both stacks and add the row here.
_AUTH_HEAD_BY_PIN = {
    "2.4.0": "93244e0ecfbf",
}

_AUTH_IMAGE = re.compile(r"^\s*image:\s*tepochtli/fa-auth-m8:(\S+)", re.MULTILINE)
_REVISION = re.compile(r"^revision(?:\s*:[^=]+)?\s*=\s*['\"]([0-9a-f]+)['\"]", re.MULTILINE)
_DOWN_REVISION = re.compile(
    r"^down_revision(?:\s*:[^=]+)?\s*=\s*(?:['\"]([0-9a-f]+)['\"]|None)", re.MULTILINE
)


def _auth_pins(stack: str) -> set[str]:
    pins: set[str] = set()
    for compose in sorted((_COMPOSE_DIR / stack).glob("docker-compose*.yml")):
        pins.update(_AUTH_IMAGE.findall(compose.read_text()))
    return pins


def _chain(versions: Path) -> dict[str, str | None]:
    """Map each revision in *versions* to its down_revision."""
    chain: dict[str, str | None] = {}
    for path in sorted(versions.glob("*.py")):
        text = path.read_text()
        revision = _REVISION.search(text)
        down = _DOWN_REVISION.search(text)
        assert revision and down, f"{path.name}: no revision/down_revision header"
        chain[revision.group(1)] = down.group(1)
    return chain


def _single_head(chain: dict[str, str | None]) -> str:
    parents = set(chain.values())
    missing = {down for down in parents if down is not None} - set(chain)
    assert not missing, f"down_revision(s) with no file: {sorted(missing)}"
    roots = [rev for rev, down in chain.items() if down is None]
    assert len(roots) == 1, f"expected one root revision, found {roots}"
    heads = [rev for rev in chain if rev not in parents]
    assert len(heads) == 1, f"expected one head revision, found {heads}"
    return heads[0]


@pytest.mark.parametrize("stack", _STACKS)
def test_stack_pins_one_fa_auth_tag_with_a_recorded_head(stack: str) -> None:
    pins = _auth_pins(stack)
    assert len(pins) == 1, f"{stack}: fa-auth-m8 pinned to several tags: {sorted(pins)}"
    (pin,) = pins
    assert pin in _AUTH_HEAD_BY_PIN, (
        f"{stack}: fa-auth-m8 {pin} has no recorded migration head. Copy that tag's "
        "postgres_m8 auth_user chain into shared_migrations/auth_user/versions/ "
        "and add its head to _AUTH_HEAD_BY_PIN."
    )


@pytest.mark.parametrize("stack", _STACKS)
def test_committed_auth_head_matches_the_pinned_image(stack: str) -> None:
    (pin,) = _auth_pins(stack)
    versions = _COMPOSE_DIR / stack / "shared_migrations" / "auth_user" / "versions"
    head = _single_head(_chain(versions))
    assert head == _AUTH_HEAD_BY_PIN[pin], (
        f"{stack}: auth migration head {head} does not match fa-auth-m8 {pin} "
        f"({_AUTH_HEAD_BY_PIN[pin]})"
    )


def test_stacks_share_one_auth_chain() -> None:
    chains = {
        stack: _chain(_COMPOSE_DIR / stack / "shared_migrations" / "auth_user" / "versions")
        for stack in _STACKS
    }
    assert chains["dev_ui_m8"] == chains["hardened_ui_m8"]


@pytest.mark.parametrize("stack", _STACKS)
def test_only_the_auth_chain_is_tracked(stack: str) -> None:
    lines = (_COMPOSE_DIR / stack / ".gitignore").read_text().splitlines()
    assert "shared_migrations/*" in lines, f"{stack}: shared_migrations/ must stay ignored"
    assert "!shared_migrations/auth_user/" in lines, f"{stack}: the auth chain must be tracked"
    assert not any(
        line.startswith("!shared_migrations/") and line != "!shared_migrations/auth_user/"
        for line in lines
    ), f"{stack}: only shared_migrations/auth_user/ may be re-included"


@pytest.mark.parametrize("stack", _STACKS)
def test_no_legacy_m8_app_tree(stack: str) -> None:
    # Neither media-service-m8 3.0.x nor 4.0.0 writes m8_app/, so it can only
    # come back by hand; 3.0.x would copy its media revision in again.
    assert not (_COMPOSE_DIR / stack / "shared_migrations" / "m8_app").exists()


class TestChainHelpers:
    def _write(self, tmp_path: Path, name: str, rev: str, down: str | None) -> None:
        down_src = "None" if down is None else f"'{down}'"
        (tmp_path / f"{name}.py").write_text(
            f"revision: str = '{rev}'\ndown_revision: Union[str, None] = {down_src}\n"
        )

    def test_branched_chain_is_rejected(self, tmp_path: Path) -> None:
        self._write(tmp_path, "a", "aaaa", None)
        self._write(tmp_path, "b", "bbbb", "aaaa")
        self._write(tmp_path, "c", "cccc", "aaaa")
        with pytest.raises(AssertionError, match="one head"):
            _single_head(_chain(tmp_path))

    def test_dangling_down_revision_is_rejected(self, tmp_path: Path) -> None:
        self._write(tmp_path, "a", "aaaa", None)
        self._write(tmp_path, "b", "bbbb", "ffff")
        with pytest.raises(AssertionError, match="no file"):
            _single_head(_chain(tmp_path))

    def test_double_quoted_headers_parse(self, tmp_path: Path) -> None:
        (tmp_path / "a.py").write_text('revision: str = "aaaa"\ndown_revision = None\n')
        assert _chain(tmp_path) == {"aaaa": None}
