"""No media container mounts ``shared_migrations`` (media-service-m8 T36b).

These tests parse the compose files directly — no running Docker required.

Alembic imports every ``.py`` file of every version location to build its
revision map, ``upgrade pkg@head`` included. ``shared_migrations`` is a
directory several containers write (``auth_user_service`` and, in
``dev_local_full_ui_m8``, ``migrations-init``, ``prompt_engine_service`` and
``reparto_service``), so mounting it into a media container let any of them
run code in media at its next start. The media-service-m8 release carrying
T36b ships every revision it resolves inside the image.

Every compose file of every stack is checked, overlays included, so a new
stack or an ``!override`` cannot bring the mount back. ``auth_user_service``
keeps its own mount; that residual belongs to the services that share it.
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

_COMPOSE_ROOT = Path(__file__).parent.parent
COMPOSE_FILES = sorted(_COMPOSE_ROOT.glob("*/docker-compose*.yml"))


class _ComposeLoader(yaml.SafeLoader):
    """SafeLoader that tolerates Compose's `!reset` / `!override` merge tags."""


def _identity(loader: _ComposeLoader, node: yaml.Node) -> object:
    if isinstance(node, yaml.SequenceNode):
        return loader.construct_sequence(node, deep=True)
    if isinstance(node, yaml.MappingNode):
        return loader.construct_mapping(node, deep=True)
    return loader.construct_scalar(node)


_ComposeLoader.add_constructor("!reset", _identity)
_ComposeLoader.add_constructor("!override", _identity)


def _services(path: Path) -> dict:
    data = yaml.load(path.read_text(encoding="utf-8"), Loader=_ComposeLoader)
    return (data or {}).get("services") or {}


def _mounts(block: dict) -> list[tuple[str, str]]:
    """(source, target) of every volume, short and long syntax alike."""
    mounts = []
    for volume in block.get("volumes") or []:
        if isinstance(volume, dict):
            mounts.append(
                (str(volume.get("source", "")), str(volume.get("target", "")))
            )
        else:
            parts = str(volume).split(":")
            mounts.append((parts[0], parts[1] if len(parts) > 1 else ""))
    return mounts


def _is_media(name: str) -> bool:
    return name.startswith("media_service") or name.startswith("media_worker")


def _ids(path: Path) -> str:
    return str(path.relative_to(_COMPOSE_ROOT))


def test_every_stack_is_covered():
    names = {_ids(p) for p in COMPOSE_FILES}
    assert {
        "dev_local_full_ui_m8/docker-compose.yml",
        "dev_ui_m8/docker-compose.yml",
        "hardened_ui_m8/docker-compose.yml",
        "hardened_ui_m8/docker-compose.production.yml",
    } <= names


@pytest.mark.parametrize("compose", COMPOSE_FILES, ids=_ids)
def test_every_compose_file_with_media_declares_media_service(compose):
    """Guard the guard: the check below really sees the media web service."""
    services = _services(compose)
    if any(_is_media(name) for name in services):
        assert "media_service" in services


@pytest.mark.parametrize("compose", COMPOSE_FILES, ids=_ids)
def test_no_media_container_mounts_shared_migrations(compose):
    for name, block in _services(compose).items():
        if not _is_media(name):
            continue
        for source, target in _mounts(block or {}):
            assert "shared_migrations" not in source, (compose.name, name, source)
            assert not target.startswith("/opt/shared_migrations"), (
                compose.name,
                name,
                target,
            )


def test_the_short_and_long_syntax_are_both_read():
    block = {
        "volumes": [
            "./shared_migrations:/opt/shared_migrations",
            {"type": "bind", "source": "./x", "target": "/opt/y"},
            "named_volume",
        ]
    }
    assert _mounts(block) == [
        ("./shared_migrations", "/opt/shared_migrations"),
        ("./x", "/opt/y"),
        ("named_volume", ""),
    ]


def test_readme_names_the_residual_and_the_3_0_6_repin():
    text = (_COMPOSE_ROOT / "README.md").read_text(encoding="utf-8")
    for needle in (
        "`media_service` no longer mounts `shared_migrations` at all",
        "cannot run without the\n  mount.",
        "Repin\n  before deploying either stack.",
        "a residual for those\n  services' owners.",
    ):
        assert needle in text, needle
