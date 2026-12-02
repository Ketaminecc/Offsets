#!/usr/bin/env python3
"""Build the internal Roblox mirror from JustValkz/Offsets."""

import json
import sys
from datetime import datetime, timezone


def read_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def read_text(path):
    with open(path, encoding="utf-8") as handle:
        return handle.read().strip()


def minute_precision(value):
    """Keep the publish time stable across repeated workflow runs."""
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


def previous_updated_at(meta_path, build):
    """Keep the last publish time when the GitHub commit lookup is unavailable."""
    try:
        meta = read_json(meta_path)
    except (OSError, ValueError):
        return ""
    if not isinstance(meta, dict) or meta.get("build") != build:
        return ""
    return str(meta.get("updatedAt") or "").strip()


def build_mirror(offsets_path, version_path, mirror_path, meta_path, expected_build, updated_at):
    raw = read_json(offsets_path)
    metadata = raw.get("metadata")
    if not isinstance(metadata, dict):
        raise SystemExit("JustValkz offsets.json has no metadata object")

    build = str(metadata.get("roblox_version") or "").strip()
    if not build:
        raise SystemExit("JustValkz offsets.json has no metadata.roblox_version")

    version = read_text(version_path)
    if version and version != build:
        raise SystemExit(f"version file {version!r} does not match metadata {build!r}")
    if expected_build and build != expected_build:
        raise SystemExit(f"JustValkz dump is {build!r}, expected {expected_build!r}")

    offsets = raw.get("offsets")
    if not isinstance(offsets, dict) or not offsets:
        raise SystemExit("JustValkz offsets.json has no offsets object")

    count = 0
    for group, members in offsets.items():
        if not isinstance(members, dict):
            raise SystemExit(f"JustValkz group {group!r} is not an object")
        for name, value in members.items():
            if isinstance(value, (dict, list)):
                raise SystemExit(f"JustValkz offset {group}.{name} is not a scalar")
            count += 1

    try:
        declared = int(metadata.get("total_offsets"))
    except (TypeError, ValueError):
        declared = None
    if declared is not None and declared != count:
        raise SystemExit(f"JustValkz declares {declared} offsets but contains {count}")

    updated_at = minute_precision(updated_at) or previous_updated_at(meta_path, build)
    if not updated_at:
        updated_at = (
            datetime.now(timezone.utc)
            .replace(second=0, microsecond=0)
            .isoformat()
            .replace("+00:00", "Z")
        )

    dumper = str(metadata.get("dumper") or "").strip() or None
    mirror = {
        "Source": "https://github.com/JustValkz/Offsets",
        "Roblox Version": build,
        "Dumper Version": dumper,
        "Total Offsets": count,
        "Offsets": offsets,
    }
    with open(mirror_path, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(mirror, handle, ensure_ascii=False, separators=(",", ":"))

    meta = {
        "source": "https://github.com/JustValkz/Offsets",
        "upstream": "JustValkz/Offsets",
        "kind": "internal",
        "build": build,
        "updatedAt": updated_at,
        "count": count,
        "dumper": dumper,
    }
    with open(meta_path, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(meta, handle, indent=2)
        handle.write("\n")

    print(f"Mirrored internal Roblox {build} ({count} offsets, updated {updated_at})")


if __name__ == "__main__":
    if len(sys.argv) != 7:
        raise SystemExit(
            "usage: build_roblox_internal.py "
            "<offsets.json> <version> <mirror.json> <meta.json> <expected-build> <updated-at>"
        )
    build_mirror(*sys.argv[1:])
