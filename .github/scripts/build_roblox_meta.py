#!/usr/bin/env python3
"""Build the Roblox mirror metadata from imtheo's offsets and versions feeds."""

import json
import sys
from datetime import datetime, timezone


def read_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def parse_dumped_at(value):
    text = str(value or "").strip()
    try:
        parsed = datetime.strptime(text, "%H:%M %d/%m/%Y").replace(tzinfo=timezone.utc)
    except ValueError:
        return ""
    return parsed.isoformat().replace("+00:00", "Z")


def minute_precision(value):
    """Keep timestamps stable across imtheo's sub-minute feed refreshes."""
    text = str(value or "").strip()
    if not text:
        return ""
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return text
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return (
        parsed.astimezone(timezone.utc)
        .replace(second=0, microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


# imtheo includes a per-session Humanoid.PlatformStatePointer that changes on
# every fetch and is not part of its declared Total Offsets. Keeping it makes
# the mirror commit on every run, so drop it during normalization.
VOLATILE_OFFSETS = {("Humanoid", "PlatformStatePointer")}


def normalize_offsets(raw):
    removed = []
    offsets = raw.get("Offsets")
    if not isinstance(offsets, dict):
        return removed

    for group, name in VOLATILE_OFFSETS:
        members = offsets.get(group)
        if isinstance(members, dict) and name in members:
            del members[name]
            removed.append(f"{group}.{name}")
    return removed


def write_offsets(path, raw):
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(raw, handle, ensure_ascii=False, separators=(",", ":"))


def previous_updated_at(meta_path, build):
    """Keep the last publish time when the versions feed is temporarily down."""
    try:
        meta = read_json(meta_path)
    except (OSError, ValueError):
        return ""
    if not isinstance(meta, dict) or meta.get("build") != build:
        return ""
    return str(meta.get("updatedAt") or "").strip()


def build_meta(offsets_path, versions_path, meta_path):
    raw = read_json(offsets_path)
    versions = read_json(versions_path)

    if not isinstance(raw, dict):
        raise SystemExit("imtheo offsets response is not an object")

    build = str(raw.get("Roblox Version") or "").strip()
    if not build:
        raise SystemExit("imtheo offsets response has no Roblox Version")

    offsets = raw.get("Offsets")
    if not isinstance(offsets, dict) or not offsets:
        raise SystemExit("imtheo offsets response has no Offsets")

    removed = normalize_offsets(raw)
    if removed:
        write_offsets(offsets_path, raw)

    entries = versions if isinstance(versions, list) else []
    entry = next(
        (item for item in entries if isinstance(item, dict) and item.get("version") == build),
        None,
    )
    updated_at = str(
        (entry or {}).get("last_updated") or (entry or {}).get("created_at") or ""
    ).strip()
    if not updated_at:
        updated_at = previous_updated_at(meta_path, build)
    if not updated_at:
        updated_at = parse_dumped_at(raw.get("Dumped At"))
    if not updated_at:
        raise SystemExit("could not determine when imtheo published this dump")
    updated_at = minute_precision(updated_at)

    try:
        count = int(raw.get("Total Offsets"))
    except (TypeError, ValueError):
        count = None

    meta = {
        "source": "https://offsets.imtheo.lol",
        "build": build,
        "updatedAt": updated_at,
        "count": count,
        "dumper": str(raw.get("Dumper Version") or "").strip() or None,
        "dumpedAt": str(raw.get("Dumped At") or "").strip() or None,
    }

    with open(meta_path, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(meta, handle, indent=2)
        handle.write("\n")

    print(f"Mirrored Roblox {build} ({count} offsets, updated {updated_at})")
    if removed:
        print(f"Dropped volatile pointer(s): {', '.join(removed)}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(
            "usage: build_roblox_meta.py <offsets.json> <versions.json> <meta.json>"
        )
    build_meta(sys.argv[1], sys.argv[2], sys.argv[3])
