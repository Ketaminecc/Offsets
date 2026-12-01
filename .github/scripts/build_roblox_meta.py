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

    entries = versions if isinstance(versions, list) else []
    entry = next(
        (item for item in entries if isinstance(item, dict) and item.get("version") == build),
        None,
    )
    updated_at = str(
        (entry or {}).get("last_updated") or (entry or {}).get("created_at") or ""
    ).strip()
    if not updated_at:
        updated_at = parse_dumped_at(raw.get("Dumped At"))
    if not updated_at:
        raise SystemExit("could not determine when imtheo published this dump")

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


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(
            "usage: build_roblox_meta.py <offsets.json> <versions.json> <meta.json>"
        )
    build_meta(sys.argv[1], sys.argv[2], sys.argv[3])
