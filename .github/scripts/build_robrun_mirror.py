#!/usr/bin/env python3
"""Build the compact Rob Run offset mirror from KittyHook's class dump.

The live KittyHook dump is ~110 MB because it contains every Unity type,
method, parameter, and enum value. The site only needs field offsets, so this
script keeps the game's own namespaces and writes a small deterministic JSON
file that the browser can load quickly.
"""

from __future__ import annotations

import json
import os
import re
import sys
from collections import Counter

# Game code only. Engine, third-party, and compiler-generated types are not
# useful on the offsets page and are what made the raw dump unloadable.
GAME_ROOTS = {"Models", "Game", "ClientCore"}

# Bump when the output shape changes. The workflow uses this to decide whether
# the existing mirror can be reused even if the upstream timestamp is unchanged.
MIRROR_FORMAT = 2

# Fields the site highlights at the top of the page. If the upstream dump
# renames one of these, keep publishing the mirror but warn so it can be fixed.
KEY_FIELDS = [
    "BattleCharacterModel.Transform",
    "BattleCharacterModel.IsDead",
    "BattleCharacterModel.Weapon",
    "WorldEntitiesModel.BattleCharacters",
    "HealthModel._health",
    "HealthModel._isDead",
    "CharacterTransformModel.X",
    "CharacterTransformModel.Y",
    "CharacterTransformModel.Z",
]

BACKING_FIELD = re.compile(r"^<(.*)>k__BackingField$")
HEX_VALUE = re.compile(r"^0x[0-9a-fA-F]+$")


def offset_hex(field: dict) -> str | None:
    raw = field.get("offset_hex")
    if isinstance(raw, str) and HEX_VALUE.match(raw):
        return "0x" + raw[2:].upper()

    value = field.get("offset")
    if isinstance(value, int) and not isinstance(value, bool):
        return f"0x{value:X}"

    return None


def field_name(value: object) -> str:
    name = str(value or "").strip()
    match = BACKING_FIELD.match(name)
    return match.group(1) if match else name


def build_mirror(data: dict, updated_at: str = "") -> tuple[dict, dict]:
    types = data.get("types")
    if not isinstance(types, list) or not types:
        raise ValueError("dump does not contain a types array")

    game_types = []
    name_counts = Counter()

    for entry in types:
        if not isinstance(entry, dict):
            continue
        namespace = str(entry.get("namespace") or "")
        if namespace.split(".")[0] not in GAME_ROOTS:
            continue
        name = str(entry.get("name") or "").strip()
        if not name or name.startswith("<"):
            continue
        game_types.append(entry)
        name_counts[name] += 1

    classes: dict[str, str] = {}
    statics: dict[str, str] = {}
    seen_fields: set[tuple[str, str]] = set()

    for entry in game_types:
        name = str(entry.get("name") or "").strip()
        full_name = str(entry.get("full_name") or "").strip()
        # A handful of simple names exist in two namespaces. Use the full name
        # for those so their fields do not silently overwrite each other.
        class_name = full_name if name_counts[name] > 1 and full_name else name

        for field in entry.get("fields") or []:
            if not isinstance(field, dict):
                continue
            value = offset_hex(field)
            if value is None:
                continue
            field_key = field_name(field.get("name"))
            if not field_key:
                continue
            key = (class_name, field_key)
            if key in seen_fields:
                continue
            seen_fields.add(key)
            target = statics if field.get("is_static") else classes
            target[f"{class_name}.{field_key}"] = value

    if len(classes) < 1000:
        raise ValueError(f"only {len(classes)} game fields were extracted; the dump shape likely changed")

    globals_map: dict[str, str] = {}

    for key, value in sorted((data.get("unity_offsets") or {}).items()):
        text = str(value).strip()
        if text:
            globals_map[f"Unity.{key}"] = text

    for key, value in sorted((data.get("gc_internals") or {}).items()):
        if isinstance(value, int) and not isinstance(value, bool):
            globals_map[f"GC.{key}"] = f"0x{value:X}"
        else:
            text = str(value).strip()
            if text:
                globals_map[f"GC.{key}"] = text

    if data.get("image_base"):
        globals_map["ImageBase"] = str(data["image_base"])
    if data.get("image"):
        globals_map["Image"] = str(data["image"])

    version = str(data.get("game_version") or "").strip()
    steam_build = str(data.get("steam_build_id") or "").strip()
    build = f"{version} ({steam_build})" if version and steam_build else version or steam_build or "unknown"

    mirror = {
        "Game": str(data.get("game") or "Rob Run").title(),
        "Build": build,
        "Engine": "Unity",
        "Classes": dict(sorted(classes.items())),
        "Statics": dict(sorted(statics.items())),
        "Globals": dict(sorted(globals_map.items())),
    }
    if updated_at:
        mirror["UpdatedAt"] = updated_at

    meta = {
        "format": MIRROR_FORMAT,
        "game": "Rob Run",
        "build": build,
        "updatedAt": updated_at,
        "count": len(classes) + len(statics) + len(globals_map),
    }

    return mirror, meta


def main() -> int:
    if len(sys.argv) not in (4, 5):
        print(
            "usage: build_robrun_mirror.py <input.json> <mirror.json> <meta.json> [updated_at]",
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
        print(f"build_robrun_mirror: {error}", file=sys.stderr)
        return 1

    missing = [key for key in KEY_FIELDS if key not in mirror["Classes"] and key not in mirror["Statics"]]
    if missing:
        print(f"build_robrun_mirror: warning: key fields missing: {', '.join(missing)}", file=sys.stderr)

    for path, payload in ((mirror_path, mirror), (meta_path, meta)):
        temp = f"{path}.tmp"
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        with open(temp, "w", encoding="utf-8", newline="\n") as handle:
            json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
            handle.write("\n")
        os.replace(temp, path)

    print(
        f"build_robrun_mirror: wrote {meta['count']} offsets "
        f"({len(mirror['Classes'])} classes, {len(mirror['Statics'])} statics, "
        f"{len(mirror['Globals'])} globals) for build {meta['build']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
