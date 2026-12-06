# Ketamine.cc Offsets API v1

A static, CDN-backed JSON API for the same offsets shown on
[the offsets site](https://www.ketaminecc.website/Offsets/). Point your cheat,
loader, or build script at it to fetch offsets at runtime and auto-update after
a game patch.

```
Base URL: https://www.ketaminecc.website/Offsets/api/v1
```

- **No API key, no cookies, no auth.** HTTPS only.
- **CORS:** `Access-Control-Allow-Origin: *`, so it also works from a browser.
- **Format:** UTF-8 JSON. One file per game, plus a small `latest.json` for
  cheap polling.
- **Checksums:** every game has a SHA-256 for the exact `offsets.json` bytes.
- **Coverage:** 15 mirrored titles (KittyHook, DayZ, Roblox, Rob Run). See
  [Coverage](#coverage).
- **Generated from the same normalizer the site uses**, so field names and
  sections match the UI exactly.

> The API is read-only reference data. It is not the license validation API.
> License endpoints live on the store API and are documented separately.

---

## Quick start

```bash
BASE=https://www.ketaminecc.website/Offsets/api/v1

# 1. List every available game with its current build and checksum
curl -sS "$BASE/index.json" | jq '.games[] | {slug, build, sha256}'

# 2. Check one game cheaply (poll this)
curl -sS "$BASE/games/cs2/latest.json" | jq

# 3. Fetch the offsets
curl -sS "$BASE/games/cs2/offsets.json" -o cs2-offsets.json

# 4. Verify the download against latest.json
sha256sum cs2-offsets.json
```

Current CS2 lookup:

```json
{
  "sections": [
    {
      "key": "client.dll",
      "pathPrefix": "client.dll.",
      "offsets": {
        "dwViewMatrix": "0x25643D0"
      }
    }
  ]
}
```

Full path: `client.dll.dwViewMatrix`.

---

## Endpoints

| Method | Path | Purpose | Typical size |
| --- | --- | --- | --- |
| `GET` | `/index.json` | Catalog: all games, builds, checksums, URLs | ~8 KB |
| `GET` | `/games/{slug}/latest.json` | Lightweight build/checksum probe | < 1 KB |
| `GET` | `/games/{slug}/offsets.json` | Complete normalized offsets | 1 KB – 2.4 MB |

All `urls` values in responses are **relative to the API base URL**, not to the
file that contains them.

### `GET /index.json`

Returns every published game, in the site's curated order. Use it to discover
slugs and to check whether any game changed since your last build.

```json
{
  "api": "ketamine-offsets",
  "schemaVersion": 1,
  "docs": "https://www.ketaminecc.website/Offsets/api.html",
  "asOf": "2026-12-04T18:24:51Z",
  "gameCount": 15,
  "games": [
    {
      "slug": "cs2",
      "name": "Counter-Strike 2",
      "build": "Build 14201 (Nov 26)",
      "updatedAt": "2026-11-26T11:00:42.377323+00:00",
      "engine": "",
      "source": "kittyhook",
      "offsetCount": 33,
      "numericCount": 33,
      "sectionCount": 5,
      "sha256": "f6fc9a1190f330e4b67cd7b3711e3332f4bd1e3090af13a01e37135d29f9230f",
      "size": 2427,
      "urls": {
        "offsets": "games/cs2/offsets.json",
        "latest": "games/cs2/latest.json"
      }
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `api` | Always `ketamine-offsets`. |
| `schemaVersion` | Payload schema. Additive changes do not bump it. |
| `asOf` | Newest `updatedAt` among the games in this catalog. |
| `gameCount` | Number of published games. |
| `slug` | Stable lowercase game id used in URLs. |
| `build` | Upstream build label. Can be `unknown` or a date-style label. |
| `updatedAt` | Upstream dump timestamp, ISO-8601 when available. |
| `engine` | Engine label when the upstream dump provides one, otherwise `""`. |
| `source` | Upstream source id (`kittyhook`, `dayz-data`, `imtheo`, `justvalkz`). |
| `offsetCount` | Number of fields in `offsets.json`. |
| `numericCount` | How many of those values parse as numbers at build time. |
| `sectionCount` | Number of entries in `sections`. |
| `sha256` | SHA-256 of the exact `offsets.json` bytes. |
| `size` | Byte length of `offsets.json`. |
| `urls.offsets` / `urls.latest` | Relative endpoints for the game. |

### `GET /games/{slug}/latest.json`

Small file intended for polling. It carries the same identity fields as
`index.json` plus the checksum and size of the matching `offsets.json`.

```json
{
  "api": "ketamine-offsets",
  "schemaVersion": 1,
  "slug": "cs2",
  "name": "Counter-Strike 2",
  "build": "Build 14201 (Nov 26)",
  "updatedAt": "2026-11-26T11:00:42.377323+00:00",
  "engine": "",
  "source": "kittyhook",
  "offsetCount": 33,
  "numericCount": 33,
  "sectionCount": 5,
  "sha256": "f6fc9a1190f330e4b67cd7b3711e3332f4bd1e3090af13a01e37135d29f9230f",
  "size": 2427,
  "urls": {
    "offsets": "games/cs2/offsets.json"
  }
}
```

Treat `sha256` as the authoritative change signal. `build` is a human label and
is not guaranteed to be unique or present for every title.

### `GET /games/{slug}/offsets.json`

The full normalized dump. The example below is abbreviated; the real file
contains every field listed by `offsetCount`.

```json
{
  "api": "ketamine-offsets",
  "schemaVersion": 1,
  "slug": "cs2",
  "name": "Counter-Strike 2",
  "build": "Build 14201 (Nov 26)",
  "updatedAt": "2026-11-26T11:00:42.377323+00:00",
  "engine": "",
  "source": "kittyhook",
  "offsetCount": 33,
  "numericCount": 33,
  "sectionCount": 5,
  "sections": [
    {
      "key": "client.dll",
      "title": "client.dll",
      "pathPrefix": "client.dll.",
      "offsets": {
        "dwEntityList": "0x27145B0",
        "dwLocalPlayerController": "0x2536300",
        "dwLocalPlayerPawn": "0x255EAB8",
        "dwViewMatrix": "0x25643D0"
      }
    },
    {
      "key": "engine2.dll",
      "title": "engine2.dll",
      "pathPrefix": "engine2.dll.",
      "offsets": {
        "dwBuildNumber": "0x6B2D1C",
        "dwNetworkGameClient": "0x9AFB70"
      }
    }
  ]
}
```

#### Sections and paths

`sections` is an ordered array. Each section has:

| Field | Meaning |
| --- | --- |
| `key` | Machine key for the section. For CS2 this is the module name. |
| `title` | Display title, identical to the site's group name. |
| `pathPrefix` | Prefix to prepend to a field name to get the full path. |
| `offsets` | Map of **field name** to **value string**. |

The full path of a field is:

```text
fullPath = section.pathPrefix + fieldName
```

Examples:

| Section | Field | Full path |
| --- | --- | --- |
| `client.dll` | `dwViewMatrix` | `client.dll.dwViewMatrix` |
| `Globals` | `GWorld` | `Globals.GWorld` |
| `General` (top-level fields) | `SomeField` | `SomeField` (`pathPrefix` is empty) |

Look up fields by `path`, or build a flat map once:

```python
flat = {}
for section in data["sections"]:
    for name, value in section["offsets"].items():
        flat[section["pathPrefix"] + name] = value

view_matrix = flat["client.dll.dwViewMatrix"]
```

#### Values

- **Hex addresses** are strings such as `"0x25643D0"`. Parse them as unsigned
  integers with `int(value, 16)` / `std::stoull(value, nullptr, 16)`.
- **Decimals** are also strings (`"88"`). Parse with base 10 when there is no
  `0x` prefix.
- **Non-numeric literals** exist. FiveM currently uses `"resolved"` placeholders;
  other dumps can contain `"true"` / `"false"`. Check the prefix before parsing.
- **`numericCount`** tells you how many fields are numeric without scanning the
  whole file.
- The API does not relocate or rebase anything. Values are exactly what the
  upstream dump published and what the site displays. For CS2, sections name
  the module (`client.dll`, `engine2.dll`, ...); for other engines, use the
  section the same way the site does.

---

## Auto-update recipe

The intended runtime loop:

1. On startup, load your cached `offsets.json` and `latest.json`.
2. Every 10–15 minutes (and after a game patch), `GET latest.json`.
3. If `sha256` matches your cached checksum, do nothing.
4. Otherwise download `offsets.json`, hash the **decoded response body** (the
   exact JSON bytes, after any HTTP content decoding), and compare with
   `latest.sha256`.
5. If the hash matches, parse it, rebuild your lookup table, and swap it in
   atomically. Persist the new file and checksum.
6. If anything fails (network, HTTP status, JSON parse, checksum), keep the last
   known-good offsets and retry later. Never replace a working cache with an
   unverified file.

Python:

```python
import hashlib
import json
import pathlib
import urllib.request

BASE = "https://www.ketaminecc.website/Offsets/api/v1"
CACHE = pathlib.Path("cache")
CACHE.mkdir(exist_ok=True)

def get(path: str) -> bytes:
    request = urllib.request.Request(
        f"{BASE}/{path}",
        headers={"User-Agent": "MyLoader/1.0 (+https://example.com)"},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.read()

def load_game(slug: str) -> dict:
    latest_path = CACHE / f"{slug}.latest.json"
    offsets_path = CACHE / f"{slug}.offsets.json"

    latest = json.loads(get(f"games/{slug}/latest.json"))

    if offsets_path.exists() and latest_path.exists():
        cached = json.loads(latest_path.read_text("utf-8"))
        if cached.get("sha256") == latest["sha256"]:
            return json.loads(offsets_path.read_text("utf-8"))

    raw = get(latest["urls"]["offsets"])
    if hashlib.sha256(raw).hexdigest() != latest["sha256"]:
        raise RuntimeError("checksum mismatch; keeping the last known-good dump")

    data = json.loads(raw)
    offsets_path.write_bytes(raw)
    latest_path.write_text(json.dumps(latest, indent=2), "utf-8")
    return data

cs2 = load_game("cs2")
```

C++ field lookup after downloading and parsing both files:

```cpp
#include <nlohmann/json.hpp>
#include <optional>
#include <string>

std::optional<std::string> find_offset(const nlohmann::json& dump,
                                       const std::string& sectionKey,
                                       const std::string& fieldName) {
  for (const auto& section : dump.at("sections")) {
    if (section.at("key").get<std::string>() != sectionKey) continue;
    const auto& offsets = section.at("offsets");
    auto it = offsets.find(fieldName);
    if (it != offsets.end()) return it->get<std::string>();
  }
  return std::nullopt;
}

// auto dump = nlohmann::json::parse(offsetsBody);
// auto vm = find_offset(dump, "client.dll", "dwViewMatrix");
// if (vm) auto address = std::stoull(*vm, nullptr, 16);
```

Verify the SHA-256 of `offsetsBody` before parsing. The checksum covers the
decoded UTF-8 JSON document, not the gzip wire bytes. Windows CNG (`bcrypt.h`)
or any small SHA-256 implementation works; do not skip this step just because
the connection is HTTPS.

---

## Caching, ETags, and polling

GitHub Pages serves the API through its CDN:

- `Cache-Control: max-age=600` (10 minutes)
- `ETag` and `Last-Modified` are present. In testing, `If-Modified-Since`
  returned `304 Not Modified`, while the CDN ignored `If-None-Match` and
  returned `200`, so do not require a 304.
- `Access-Control-Allow-Origin: *`

Recommended client behavior:

- Poll **`latest.json`**, not `offsets.json`. It is under 1 KB.
- Poll no faster than every **10 minutes**. 15 minutes is plenty for patches.
- If you want conditional requests from a native HTTP client, send
  `If-Modified-Since` with the previous `Last-Modified` value. A 304 has no
  body. If the CDN answers 200 anyway, compare `sha256` as usual. Browser
  clients should skip conditional headers and do a plain GET, because the CDN's
  304 responses omit `Access-Control-Allow-Origin`.
- Download `offsets.json` only when `sha256` changed.
- The API is rebuilt on a schedule (currently every 30 minutes). Upstream
  mirrors update at different intervals, so a fresh game patch can take a
  little while to appear. Use `updatedAt` to show users how old the data is.
- If you must force a refresh through an intermediate cache, append a single
  changing query value (`?t=...`). Do not do this on every poll.

No API key is required, but send a descriptive `User-Agent` so traffic can be
identified if there is a problem.

---

## Coverage

| Slug | Name | Upstream |
| --- | --- | --- |
| `rust` | Rust | KittyHook |
| `cs2` | Counter-Strike 2 | KittyHook |
| `valorant` | Valorant | KittyHook |
| `apex` | Apex Legends | KittyHook |
| `fortnite` | Fortnite | KittyHook |
| `deadlock` | Deadlock | KittyHook |
| `fivem` | FiveM (GTA V) | KittyHook |
| `roblox` | Roblox (external) | imtheo |
| `roblox-internal` | Roblox (internal) | JustValkz |
| `overwatch2` | Overwatch 2 | KittyHook |
| `bloodstrike` | Blood Strike | KittyHook |
| `robrun` | Rob Run | KittyHook |
| `dayz` | DayZ | dayz-data |
| `retrac` | Retrac | KittyHook |
| `wardogs` | Wardogs | KittyHook |

Rainbow Six Siege is omitted while the upstream dump is empty. New mirrored
KittyHook games appear in `index.json` automatically once their dump is in the
catalog. Game names, logos, and trademarks belong to their respective owners.

---

## Versioning

- The URL path is versioned: `/v1`. Breaking changes ship as `/v2`; v1 stays
  available while clients migrate.
- `schemaVersion` inside the payload tracks the same contract.
- Additive fields may appear in v1 without a version bump. Parsers must ignore
  unknown fields.
- `sections` order and field order are stable for a given dump but are not part
  of the contract. Key by `path`, not by array index.

## Errors and limits

- Unknown slugs return the site's HTML 404 page because the API is static.
  Treat any non-2xx response, or a response that is not JSON, as a failed
  refresh and keep your cache.
- GitHub Pages can return `5xx` or rate-limit abusive traffic. Use exponential
  backoff (for example 1, 5, 15, 60 minutes) and a sane poll interval.
- There is no authentication and no per-key quota. Do not proxy the API for
  third parties or bulk-scrape all games continuously; poll only the games you
  actually ship.

## Disclaimer

Offsets are reference data, not a guarantee. A dump can lag a game patch, a
build label can be missing, and a field can change or disappear. Always verify
the values against the game build your software targets and keep a last
known-good copy. The API is provided as-is, without warranty.
