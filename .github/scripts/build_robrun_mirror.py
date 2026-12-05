#!/usr/bin/env python3
"""Build the compact Rob Run offset mirror from KittyHook's dump.

KittyHook has served Rob Run in two shapes:

* a large Unity class dump with a ``types`` array (legacy), and
* a compact ``Classes`` object keyed by class -> field -> hex (current).

Both are normalized to the same small mirror. The site only needs the game's
own field offsets, so the browser never has to download or flatten a whole
engine dump.
"""

from __future__ import annotations

import json
import os
import re
import sys
from collections import Counter

# Game code only. Engine, third-party, and compiler-generated types are not
# useful on the offsets page and are what made the legacy raw dump unloadable.
GAME_ROOTS = {"Models", "Game", "ClientCore"}

# Bump when the output shape changes. The workflow uses this to decide whether
# the existing mirror can be reused even if the upstream timestamp is unchanged.
MIRROR_FORMAT = 3

# Fields the site highlights at the top of the page. If the upstream dump
# renames one of these, keep publishing the mirror but warn so it can be fixed.
LEGACY_KEY_FIELDS = [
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

COMPACT_KEY_FIELDS = [
    "HealthModel._health",
    "HealthModel._isDead",
    "HealthModel._maxAmount",
    "WorldEntitiesModel._battleCharacters",
    "CharacterTransformModel.k__BackingField",
    "PlayerBattleModel.k__BackingField",
    "WeaponModel._itemInHands",
    "InVehicleModel._vehicleType",
    "CharacterInterruptModel._aimingModel",
]

BACKING_FIELD = re.compile(r"^<(.*)>k__BackingField$")
HEX_VALUE = re.compile(r"^0x[0-9a-fA-F]+$")


def normalize_hex(value: object) -> str | None:
    if isinstance(value, int) and not isinstance(value, bool):
        return f"0x{value:X}"

    text = str(value or "").strip()
    if HEX_VALUE.match(text):
        return "0x" + text[2:].upper()

    return None


def offset_hex(field: dict) -> str | None:
    return normalize_hex(field.get("offset_hex")) or normalize_hex(field.get("offset"))


def field_name(value: object) -> str:
    name = str(value or "").strip()
    match = BACKING_FIELD.match(name)
    return match.group(1) if match else name


def build_compact_classes(data: dict) -> dict[str, str]:
    classes_obj = data.get("Classes")
    if not isinstance(classes_obj, dict) or not classes_obj:
        raise ValueError("compact dump does not contain a Classes object")

    classes: dict[str, str] = {}

    for class_name, fields in classes_obj.items():
        if not isinstance(fields, dict):
            continue
        class_key = str(class_name or "").strip()
        if not class_key:
            continue

        for raw_name, raw_value in fields.items():
            field_key = field_name(raw_name)
            value = normalize_hex(raw_value)
            if not field_key or value is None:
                continue
            classes[f"{class_key}.{field_key}"] = value

    if len(classes) < 50:
        raise ValueError(
            f"only {len(classes)} compact fields were extracted; the dump shape likely changed"
        )

    return classes


def build_legacy_classes(data: dict) -> tuple[dict[str, str], dict[str, str]]:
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
        raise ValueError(
            f"only {len(classes)} game fields were extracted; the dump shape likely changed"
        )

    return classes, statics


def build_globals(data: dict, compact: bool) -> dict[str, str]:
    globals_map: dict[str, str] = {}

    if isinstance(data.get("Globals"), dict):
        for key, value in sorted(data["Globals"].items()):
            text = normalize_hex(value) or str(value or "").strip()
            if text:
                globals_map[str(key)] = text

    if compact:
        for key in ("Provider", "Process"):
            text = str(data.get(key) or "").strip()
            if text:
                globals_map[key] = text
    else:
        for key, value in sorted((data.get("unity_offsets") or {}).items()):
            text = str(value or "").strip()
            if text:
                globals_map[f"Unity.{key}"] = text

        for key, value in sorted((data.get("gc_internals") or {}).items()):
            if isinstance(value, int) and not isinstance(value, bool):
                globals_map[f"GC.{key}"] = f"0x{value:X}"
            else:
                text = str(value or "").strip()
                if text:
                    globals_map[f"GC.{key}"] = text

    if data.get("image_base"):
        globals_map["ImageBase"] = str(data["image_base"])
    if data.get("image"):
        globals_map["Image"] = str(data["image"])

    return globals_map


def build_mirror(data: dict, updated_at: str = "") -> tuple[dict, dict]:
    compact = isinstance(data.get("Classes"), dict) and not isinstance(data.get("types"), list)

    if compact:
        classes = build_compact_classes(data)
        statics: dict[str, str] = {}
        source = "compact"
        build = str(data.get("Build") or data.get("build") or "unknown").strip()
        engine = str(data.get("Engine") or "Unity").strip()
        updated = updated_at or str(data.get("UpdatedAt") or "").strip()
    else:
        classes, statics = build_legacy_classes(data)
        source = "types"
        version = str(data.get("game_version") or "").strip()
        steam_build = str(data.get("steam_build_id") or "").strip()
        build = (
            f"{version} ({steam_build})"
            if version and steam_build
            else version or steam_build or "unknown"
        )
        engine = "Unity"
        updated = updated_at or str(data.get("UpdatedAt") or "").strip()

    globals_map = build_globals(data, compact)

    mirror = {
        "Game": "Rob Run",
        "Build": build,
        "Engine": engine,
        "Classes": dict(sorted(classes.items())),
        "Statics": dict(sorted(statics.items())),
        "Globals": dict(sorted(globals_map.items())),
    }
    if updated:
        mirror["UpdatedAt"] = updated

    meta = {
        "format": MIRROR_FORMAT,
        "source": source,
        "game": "Rob Run",
        "build": build,
        "updatedAt": updated,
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

    key_fields = COMPACT_KEY_FIELDS if meta["source"] == "compact" else LEGACY_KEY_FIELDS
    missing = [
        key for key in key_fields if key not in mirror["Classes"] and key not in mirror["Statics"]
    ]
    if missing:
        print(
            f"build_robrun_mirror: warning: key fields missing: {', '.join(missing)}",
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
        f"build_robrun_mirror: wrote {meta['count']} offsets "
        f"({len(mirror['Classes'])} classes, {len(mirror['Statics'])} statics, "
        f"{len(mirror['Globals'])} globals) from the {meta['source']} dump "
        f"for build {meta['build']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
