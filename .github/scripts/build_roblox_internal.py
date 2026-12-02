#!/usr/bin/env python3
"""Build the internal-only Roblox mirror from JustValkz/Offsets.

The Internal tab is for executor and internal-client work, so it mirrors only
internal data: executor RVAs, Hyperion PE metadata, Luau struct layouts, and
Luau field-encryption shuffles. General game classes such as Camera, Humanoid,
Player, and VisualEngine are deliberately excluded.
"""

import ast
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

BUILD_RE = re.compile(r"^//\s*Roblox:\s*(\S+)\s*$", re.MULTILINE)
RESOLVED_RE = re.compile(r"^//\s*Resolved:\s*(\d+)\s*$", re.MULTILINE)
CATEGORY_RE = re.compile(r"^\s*//\s*\[([^\]]+)\]\s*$")
RVA_RE = re.compile(
    r"inline const uintptr_t\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"
    r"REBASE_RBX\((0x[0-9A-Fa-f]+)\);"
)
HYPERION_RE = re.compile(
    r"inline constexpr\s+std::(?:uint32_t|uint64_t|size_t)\s+"
    r"([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^;]+);"
)
ENCRYPTION_RE = re.compile(
    r"^\s*#define\s+([A-Za-z_][A-Za-z0-9_]*)\s+vmval([1-4])\s*$"
)
STRUCT_RE = re.compile(r"^struct\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{\s*$")
FIELD_RE = re.compile(
    r"^\s*(.*?)\b([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[[^\]]*\])?\s*;\s*"
    r"/\*\s*\(\d+\)\s*\((0x[0-9A-Fa-f]+)\)\s*\*/"
)

CATEGORY_ORDER = (
    "Core",
    "TaskScheduler",
    "Luau",
    "Globals",
    "Input",
    "Connection",
    "Crash",
)
SKIP_FIELDS = {"CommonHeader"}
SKIP_PREFIXES = ("gap_", "field_")


def read_text(path):
    with open(path, encoding="utf-8") as handle:
        return handle.read().strip()


def read_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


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


def parse_internal_offsets(path):
    """Return (build, {category: {name: rva}}, count) from internal-offsets.hpp."""
    text = read_text(path)
    build_match = BUILD_RE.search(text)
    if not build_match:
        raise SystemExit("internal-offsets.hpp has no // Roblox: <build> header")
    build = build_match.group(1)

    resolved_match = RESOLVED_RE.search(text)
    declared = int(resolved_match.group(1)) if resolved_match else None

    groups = {}
    current = None
    for line in text.splitlines():
        category_match = CATEGORY_RE.match(line)
        if category_match:
            current = category_match.group(1).strip()
            groups.setdefault(current, {})
            continue

        rva_match = RVA_RE.search(line)
        if not rva_match:
            continue
        if not current:
            raise SystemExit(f"RVA {rva_match.group(1)} appears before a category")

        name, value = rva_match.group(1), rva_match.group(2)
        if name in groups[current]:
            raise SystemExit(f"duplicate internal RVA {current}.{name}")
        groups[current][name] = value

    count = sum(len(members) for members in groups.values())
    if not count:
        raise SystemExit("internal-offsets.hpp contains no RVAs")
    if declared is not None and declared != count:
        raise SystemExit(
            f"internal-offsets.hpp declares {declared} RVAs but contains {count}"
        )
    if count < 50:
        raise SystemExit(f"internal-offsets.hpp only contains {count} RVAs")
    return build, groups, count


def evaluate_expression(expression, values):
    """Evaluate the small arithmetic expressions Hyperion uses."""

    def replace(match):
        name = match.group(1)
        return str(values[name]) if name in values else name

    cleaned = re.sub(r"\b([A-Za-z_][A-Za-z0-9_]*)\b", replace, expression)
    cleaned = cleaned.replace("ULL", "").replace("ull", "")

    try:
        tree = ast.parse(cleaned, mode="eval")
    except SyntaxError:
        return None

    for node in ast.walk(tree):
        if isinstance(node, (ast.Name, ast.Call, ast.Attribute, ast.Subscript)):
            return None

    try:
        return int(eval(compile(tree, "<hyperion>", "eval"), {"__builtins__": {}}, {}))
    except (ArithmeticError, ValueError):
        return None


def parse_hyperion(path):
    """Return the numeric PE layout constants from hyperion.hpp."""
    text = read_text(path)
    expressions = []
    for line in text.splitlines():
        match = HYPERION_RE.search(line)
        if match:
            expressions.append((match.group(1), match.group(2).strip()))

    values = {}
    for name, expression in expressions:
        try:
            values[name] = int(expression.replace("ULL", "").replace("ull", ""), 0)
        except ValueError:
            continue

    for name, expression in expressions:
        if name in values:
            continue
        value = evaluate_expression(expression, values)
        if value is None:
            raise SystemExit(f"cannot evaluate Hyperion constant {name}: {expression}")
        values[name] = value

    if len(values) < 15:
        raise SystemExit(f"hyperion.hpp only contains {len(values)} numeric constants")
    return values


def parse_luau_structs(path):
    """Return ({struct: {field: offset}}, count) from luau-structs.hpp.

    Only top-level fields of named structs are collected. Fields inside
    anonymous unions/structs are skipped because their recorded offsets are
    relative to the nested type, not the outer struct.
    """
    lines = read_text(path).splitlines()
    groups = {}
    current = None
    depth = 0

    for line in lines:
        stripped = line.strip()
        start = STRUCT_RE.match(stripped)
        if start:
            if current is None:
                current = start.group(1)
                depth = 1
                groups[current] = {}
            else:
                depth += 1
            continue

        if current is None:
            continue

        opens = line.count("{")
        closes = line.count("}")
        if depth == 1 and not opens and not closes:
            field = FIELD_RE.match(line)
            if field:
                name = field.group(2)
                if name not in SKIP_FIELDS and not name.startswith(SKIP_PREFIXES):
                    groups[current].setdefault(name, field.group(3))

        depth += opens - closes
        if depth <= 0:
            current = None
            depth = 0

    groups = {name: fields for name, fields in groups.items() if fields}
    count = sum(len(fields) for fields in groups.values())
    if len(groups) < 10 or count < 100:
        raise SystemExit(
            f"luau-structs.hpp only produced {count} fields in {len(groups)} structs"
        )
    return groups, count


def parse_encryptions(path):
    """Return the Luau VM field shuffle mappings from encryptions.hpp."""
    mappings = {}
    for line in read_text(path).splitlines():
        match = ENCRYPTION_RE.match(line)
        if match:
            mappings[match.group(1)] = f"vmval{match.group(2)}"

    if len(mappings) < 10:
        raise SystemExit(f"encryptions.hpp only contains {len(mappings)} mappings")
    return mappings


def build_mirror(dump_dir, mirror_path, meta_path, expected_build, updated_at):
    dump_dir = Path(dump_dir)
    required = (
        "internal-offsets.hpp",
        "hyperion.hpp",
        "luau-structs.hpp",
        "encryptions.hpp",
        "version",
    )
    missing = [name for name in required if not (dump_dir / name).is_file()]
    if missing:
        raise SystemExit(f"JustValkz dump is missing: {', '.join(missing)}")

    version = read_text(dump_dir / "version")
    build, executor_groups, executor_count = parse_internal_offsets(
        dump_dir / "internal-offsets.hpp"
    )

    if version and version != build:
        raise SystemExit(
            f"version file {version!r} does not match internal-offsets.hpp {build!r}"
        )
    if expected_build and build != expected_build:
        raise SystemExit(f"JustValkz dump is {build!r}, expected {expected_build!r}")

    hyperion = parse_hyperion(dump_dir / "hyperion.hpp")
    luau_structs, luau_count = parse_luau_structs(dump_dir / "luau-structs.hpp")
    encryption = parse_encryptions(dump_dir / "encryptions.hpp")

    offsets = {}
    for category in CATEGORY_ORDER:
        if category in executor_groups:
            offsets[category] = executor_groups[category]
    for category, members in executor_groups.items():
        if category not in offsets:
            offsets[category] = members

    offsets["Hyperion"] = {name: hex(value) for name, value in hyperion.items()}
    offsets["Luau Encryption"] = encryption
    for struct, fields in luau_structs.items():
        offsets[f"Luau.{struct}"] = fields

    count = sum(len(members) for members in offsets.values())
    expected_count = executor_count + len(hyperion) + len(encryption) + luau_count
    if count != expected_count:
        raise SystemExit(f"internal mirror count {count} does not match {expected_count}")

    updated_at = minute_precision(updated_at) or previous_updated_at(meta_path, build)
    if not updated_at:
        updated_at = (
            datetime.now(timezone.utc)
            .replace(second=0, microsecond=0)
            .isoformat()
            .replace("+00:00", "Z")
        )

    dumper = "Valkz Dumper 1.0"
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
        "components": {
            "executor": executor_count,
            "hyperion": len(hyperion),
            "luauStructs": luau_count,
            "luauEncryption": len(encryption),
        },
    }
    with open(meta_path, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(meta, handle, indent=2)
        handle.write("\n")

    print(
        f"Mirrored internal Roblox {build} "
        f"({count} offsets: {executor_count} executor, {len(hyperion)} Hyperion, "
        f"{luau_count} Luau struct, {len(encryption)} encryption; "
        f"updated {updated_at})"
    )


if __name__ == "__main__":
    if len(sys.argv) != 6:
        raise SystemExit(
            "usage: build_roblox_internal.py "
            "<dump-dir> <mirror.json> <meta.json> <expected-build> <updated-at>"
        )
    build_mirror(*sys.argv[1:])
