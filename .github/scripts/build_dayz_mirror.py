#!/usr/bin/env python3
"""Build the DayZ offset mirror from dayz-plugins/dayz-data.

dayz-data stores build-independent byte signatures in ``patterns.json`` and a
per-build cache under ``builds/<version>.json``. The cache is tied to an exact
executable SHA-256 and carries check bytes, so it is the most reliable public
DayZ snapshot available. This script flattens that cache into the site's
sections: code symbols, struct offsets, event vtables, and build metadata.
"""

from __future__ import annotations

import json
import os
import re
import sys

MIRROR_FORMAT = 1

KEY_FIELDS = [
    "Symbols.camera.active_state",
    "Symbols.camera.fov_update",
    "Symbols.camera.manager",
    "Structs.camera.transform_position",
    "Structs.camera.transform_rotation",
    "Symbols.session.host_address",
    "Symbols.session.host_name",
    "Symbols.input.player_controller_aim",
    "Structs.event.handlers",
]

HEX_VALUE = re.compile(r"^0x[0-9a-fA-F]+$")


def normalize_hex(value: object) -> str | None:
    if isinstance(value, int) and not isinstance(value, bool):
        return f"0x{value:X}"

    text = str(value or "").strip()
    if HEX_VALUE.match(text):
        return "0x" + text[2:].upper()

    return None


def flatten_section(entries: object, value_key: str) -> dict[str, str]:
    if not isinstance(entries, dict):
        return {}

    flattened: dict[str, str] = {}

    for name, raw in entries.items():
        value = raw.get(value_key) if isinstance(raw, dict) else raw
        hex_value = normalize_hex(value)
        key = str(name or "").strip()
        if not key or hex_value is None:
            continue
        flattened[key] = hex_value

    return flattened


def build_mirror(data: dict, updated_at: str = "") -> tuple[dict, dict]:
    build = data.get("build")
    if not isinstance(build, dict):
        raise ValueError("dump does not contain a build object")

    version = str(build.get("version") or "").strip()
    if not version:
        raise ValueError("build.version is missing")

    symbols = flatten_section(data.get("symbols"), "rva")
    structs = flatten_section(data.get("offsets"), "value")
    events = flatten_section(data.get("events"), "vtable")

    total = len(symbols) + len(structs) + len(events)
    if total < 50:
        raise ValueError(
            f"only {total} DayZ fields were extracted; the build cache shape likely changed"
        )

    globals_map: dict[str, str] = {}

    for key, label in (
        ("executable", "Executable"),
        ("sha256", "SHA256"),
        ("image_size", "ImageSize"),
        ("pe_timestamp", "PE-Timestamp"),
        ("verified", "Verified"),
        ("provenance", "Provenance"),
    ):
        text = str(build.get(key) or "").strip()
        if text:
            globals_map[label] = text

    globals_map["Source"] = "dayz-plugins/dayz-data"

    verified = str(build.get("verified") or "").strip()
    updated = updated_at or (f"{verified}T00:00:00Z" if verified else "")

    mirror = {
        "Game": "DayZ",
        "Build": version,
        "Engine": "Enfusion",
        "Symbols": dict(sorted(symbols.items())),
        "Structs": dict(sorted(structs.items())),
        "Events": dict(sorted(events.items())),
        "Globals": dict(sorted(globals_map.items())),
    }
    if updated:
        mirror["UpdatedAt"] = updated

    meta = {
        "format": MIRROR_FORMAT,
        "source": "dayz-data",
        "game": "DayZ",
        "build": version,
        "updatedAt": updated,
        "count": len(symbols) + len(structs) + len(events) + len(globals_map),
        "executable": str(build.get("executable") or ""),
        "sha256": str(build.get("sha256") or ""),
    }

    return mirror, meta


def has_field(mirror: dict, path: str) -> bool:
    section, _, name = path.partition(".")
    values = mirror.get(section)
    return isinstance(values, dict) and name in values


def main() -> int:
    if len(sys.argv) not in (4, 5):
        print(
            "usage: build_dayz_mirror.py <input.json> <mirror.json> <meta.json> [updated_at]",
            file=sys.stderr,
        )
        return 2

    source, mirror_path, meta_path = sys.argv[1:4]
    updated_at = sys.argv[4].strip() if len(sys.argv) == 5 else ""

    with open(source, "r", encoding="utf-8") as handle:
        data = json.load(handle)

    try:
        mirror, meta = build_mirror(data, updated_at)
    except ValueError as error:
        print(f"build_dayz_mirror: {error}", file=sys.stderr)
        return 1

    missing = [key for key in KEY_FIELDS if not has_field(mirror, key)]
    if missing:
        print(
            f"build_dayz_mirror: warning: key fields missing: {', '.join(missing)}",
            file=sys.stderr,
        )

    for path, payload in ((mirror_path, mirror), (meta_path, meta)):
        temp = f"{path}.tmp"
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        with open(temp, "w", encoding="utf-8", newline="\n") as handle:
            json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
            handle.write("\n")
        os.replace(temp, path)

    print(
        f"build_dayz_mirror: wrote {meta['count']} entries "
        f"({len(mirror['Symbols'])} symbols, {len(mirror['Structs'])} structs, "
        f"{len(mirror['Events'])} events, {len(mirror['Globals'])} globals) "
        f"for build {meta['build']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
