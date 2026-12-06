# Ketamine.cc

A static, three-column game-offset index for GitHub Pages. The interface uses
the self-hosted Minecraftia pixel font; offset names, values, groups, and other
code-like data stay monospace. The homepage includes instant game search in the
header, branded 3D cards that follow the cursor, and full-database downloads on
every game page. A small mascot chat in the corner answers offset, license, and
support questions from the data the page already loads. The header's **Shop**
link points back to the license store at `https://www.ketaminecc.website/`; the
store links back to `/Offsets/`.

## Live data

The site uses seven offset sources:

- **KittyHook** - `https://offsets.kittyhook.vip/api/games` for the catalog and
  `https://offsets.kittyhook.vip/games/<slug>/offsets.json` for offsets.
  KittyHook now sits behind a Cloudflare managed challenge that rejects
  datacenter and scripted clients, so the **Mirror KittyHook offsets** workflow
  copies the catalog and every compact dump into `data/kitty/`
  (`kitty-catalog.json`, `kitty-<slug>.json`) twice an hour. Pages read the
  committed mirror first and only try the live host when a mirrored file is
  missing. Roblox and Rob Run keep their dedicated mirrors, and the empty
  upstream `r6` placeholder is skipped. When the challenge blocks a run, the
  workflow exits successfully and keeps the previous snapshot, so a Cloudflare
  incident cannot blank the index.
- **Dumpspace** - `Games/GameList.json` plus the per-game
  `OffsetsInfo.json.gz`, `ClassesInfo.json.gz`, and `StructsInfo.json.gz` files
  under `https://raw.githubusercontent.com/Spuckwaffel/dumpspace/refs/heads/main/`.
- **imtheo** - `https://offsets.imtheo.lol/offsets.json` for the Roblox
  **External** tab. imtheo does not send CORS headers, so the **Mirror Roblox
  offsets** workflow copies its current dump into `data/roblox.json` and
  `data/roblox-meta.json` every ten minutes. `https://dev.imtheo.lol/Offsets` is
  the fallback when the primary host is down. The workflow validates the JSON
  and triggers a Pages deployment only when the dump changes. If the mirror is
  unavailable, the External tab falls back to KittyHook.

  Two normalizations keep the mirror idempotent: imtheo's per-session
  `Humanoid.PlatformStatePointer` is dropped because it changes on every fetch
  and is not counted in `Total Offsets`, and publish timestamps are truncated to
  whole minutes because the versions feed refreshes sub-minute. If the versions
  feed fails, the workflow writes an empty list and the script keeps the previous
  publish time (or uses the dump's `Dumped At` value on a first run). Expect the
  mirror to commit only when imtheo publishes a new build.

- **JustValkz/Offsets** - `https://github.com/JustValkz/Offsets` for the Roblox
  **Internal** tab. The workflow reads the current build's
  `internal-offsets.hpp`, `hyperion.hpp`, `luau-structs.hpp`, `encryptions.hpp`,
  and `version` files. It mirrors only internal data: the executor RVAs,
  Hyperion PE layout constants, Luau struct fields, and Luau field-encryption
  shuffles. General game classes such as Camera, Humanoid, Player, and
  VisualEngine are deliberately excluded, so the Internal tab does not repeat
  external offsets like LocalPlayer or ViewMatrix. If the current build has no
  complete dump, the last internal mirror stays in place and the page shows the
  build mismatch note. Internal and external offsets are kept as separate tabs
  and downloads rather than merged.

- **KittyHook Rob Run dump** - KittyHook has published Rob Run in two shapes:
  a legacy ~110 MB Unity class dump with a `types` array, and a current compact
  `Classes` object (about 9 KB). The **Mirror Rob Run offsets** workflow
  normalizes either shape into `data/robrun.json` and `data/robrun-meta.json`.
  It checks the small catalog first and skips the download when `updated_at`
  has not changed. The page never falls back to the raw class dump, so a future
  schema change cannot freeze it on full engine metadata.

- **dayz-plugins/dayz-data** - structured DayZ caches under
  `builds/<version>.json`, bound to an exact `DayZ_x64.exe` SHA-256 and carrying
  check bytes for every symbol. The **Mirror DayZ offsets** workflow clones the
  repository every six hours, picks the newest versioned cache, and rebuilds
  `data/dayz.json` and `data/dayz-meta.json` only when the build or its commit
  time changes. The cache is flattened into `Symbols`, `Structs`, `Events`, and
  `Globals` sections. The newest public cache is `1.29.163709`, verified on
  October 4, 2026; DayZ 1.30 (Badlands) shipped on October 15, 2026, so the page
  shows a stale-build note until `dayz-data` publishes a 1.30 cache. The mirror
  does not use Cr0mb's dumper because that dump is pre-1.30 and most of its
  values are fallbacks.

- **Fortnite field offsets** - a compact six-section dump (`Core`, `Player`,
  `Weapon`, `Aim`, `Loot`, `Pickup`) mirrored into `data/fortnite.json` and
  `data/fortnite-meta.json` every ten minutes. The mirror fingerprints the
  build and offsets, so timestamp-only upstream checks do not create commits,
  and it is preferred over the older catalog Fortnite dump when present.

The bundled offset data is the KittyHook catalog mirror, the two Roblox
mirrors, the Rob Run mirror, the DayZ mirror, and the Fortnite mirror. The
homepage reads the catalogs and mirror metadata to show a `LATEST` marker (an
update within 14 days) or the last update date, and each game page fetches its
own dump.
Dumpspace gzip files are decompressed in the browser with `DecompressionStream`.

The normalizer flattens every dump into readable sections. Nested schemas are
split into smaller groups, and large groups mount 250 rows at a time, so
multi-megabyte dumps such as Deadlock, Delta Force, or The Finals stay responsive.
Dumpspace classes and structs are merged into `Classes` and `Structs` sections
alongside the game's general offsets.

Every data request is sent with `cache: "no-store"` and a timestamp query
parameter, so a reload always asks the source for its current dump instead of
reusing a stale browser or CDN response.

## Catalog

The curated catalog lives in [`assets/js/config.js`](assets/js/config.js):

```js
{ slug: "rust", name: "Rust", icon: "assets/icons/rust.png", colors: ["#d94f32", "#7a2418"] }
```

- `games` lists the 14 curated titles with local icons and brand colors.
- `dumpspaceGames` is an allowlist of 34 popular Dumpspace titles. Each entry
  can provide a display name, one or more `match` names, and brand `colors`.
  Only these games appear; the rest of Dumpspace's catalog stays hidden.
- Matching is case- and punctuation-insensitive. Platform variants (Steam,
  Epic, PTB, Game Pass) merge into one card using the newest upload, while the
  other directories remain as fallbacks if the newest dump is incomplete.

Any new KittyHook game is appended automatically with a lettermark icon, so the
index keeps up without a code change. Adding a custom transparent icon and an
`iconWide` flag for a wordmark is optional. KittyHook placeholders with no
publish time and zero offsets are skipped, which keeps empty entries such as
Rainbow Six Siege off the grid.

## Downloads

Every game page with offsets has a **Download** menu that builds the complete
database in the browser:

| Format | Contents |
| --- | --- |
| `.h` | `#pragma once`, typed `k_*` constants, and a `kEntries` table |
| `.cpp` | The same constants plus a namespaced `find()` helper |
| `.json` | Game metadata and every section/offset pair |
| `.txt` | Human-readable `[Section]` blocks |
| `.csv` | `section,name,value` rows for spreadsheets |

Files are named `<game-slug>-offsets.<ext>`. C++ identifiers are sanitized and
deduplicated, so large dumps still produce valid constants. The exported file
always contains the full database, not just the visible 250-row chunk. Download
metadata and the JSON `source` field are branded as `ketamine.cc`.

## Offsets API

The site publishes the same normalized offsets as a static, CDN-backed JSON API
for cheats, loaders, and build scripts:

```text
https://www.ketaminecc.website/Offsets/api/v1
```

- [`API.md`](API.md) is the full developer reference: endpoints, payload schema,
  path lookup, value semantics, auto-update recipe, caching, and versioning.
- [`api.html`](api.html) is the public docs page linked from the site footer.
- No API key or cookies. CORS is `*`, responses carry `ETag`, `Last-Modified`,
  and `Cache-Control: max-age=600`.
- `index.json` lists all published games. `games/<slug>/latest.json` is a
  sub-1 KB probe with the SHA-256 of the matching dump, so clients poll it and
  download `games/<slug>/offsets.json` only when the checksum changes.
- The API is generated by
  [`.github/scripts/build_offsets_api.js`](.github/scripts/build_offsets_api.js),
  which loads the site's own normalizer from `assets/js/api.js` so field names
  and sections match the UI exactly.
- The **Build offsets API** workflow rebuilds `api/v1/` from the committed data
  and commits only when data changed. Mirror workflows dispatch it after a
  committed update; a twice-hourly schedule is the fallback. It is not
  push-triggered by mirror commits because those use `GITHUB_TOKEN`, which does
  not trigger other push workflows.

A rebuild is deterministic: running the script with unchanged data produces
zero modified files. Every game carries a SHA-256 over the exact `offsets.json`
bytes, and that checksum—not the human `build` label—is the change signal.
Public payloads omit provider metadata and contain only the dump fields.

## Game page

Two layers make large dumps quicker to scan:

- A pinned **Key offsets** group surfaces up to a dozen of the most useful fields first.
  Within each group, common fields such as entity lists, local-player pointers,
  view matrices, health, teams, and weapon data float above the alphabetical
  remainder. The priority rules live in `IMPORTANT_FIELD_RULES` and
  `IMPORTANT_SECTION_RULES` in `assets/js/site.js`. Schema sections keep their
  original order because they are class definitions rather than a hot list.
- Every offset row is an expandable `<details>` panel. Opening it shows the
  namespace, module, kind, schema class and member when applicable, full path,
  and both hexadecimal and decimal values. Copying from the row or the panel
  copies the complete address line, for example
  `client_dll.dwLocalPlayerController = 0x3E88BE0`, rather than only the hex
  value.
- The hero shows the dump time in UTC with its relative age. A game can set a
  `steamAppId` or `liveVersion` in `config.js`; when the live build is newer
  than the dump's build label, the page shows a `NEW BUILD LIVE` badge and
  names both values instead of silently treating them as equal. The badge is a
  label mismatch, not proof that the offsets changed. Steam-backed games use
  `https://api.steamcmd.net/v1/info/<appid>`, and Roblox checks the live client
  version through `clientsettingscdn.roblox.com`. Rob Run sets
  `liveBuildCheck: false` because KittyHook's build label can lag Steam while
  the dump itself stays current.

## Card interaction

Game cards use each title's brand colors for gradients, borders, and status
dots, while official full-color logos keep each game recognizable. On devices
with a fine pointer, moving the cursor across a card tilts it in 3D and moves a
soft glare highlight. The effect is disabled for touch input and when the user
prefers reduced motion.

## Mascot chat

The stand mascot in the bottom-right corner is **Keta**, a browser-only chat
helper. It answers from the same catalog and dumps as the page: offset questions
("Where's Fortnite's ViewMatrix?"), product and license questions ("What
products do you sell?"), and key, refund, and support questions. On a game page
a bare question such as "where is gworld" searches the dump that is already
loaded; elsewhere the needed KittyHook mirror is fetched once and cached in
memory. Matches can be copied with one click, and when a dump uses a different
name the reply lists related camera, matrix, or entity fields. Nothing is sent
to a server.

The **Mascots** toggle in the header hides the launcher (the only mascot left on
the site) and remembers the choice in `localStorage`; `mascot-boot.js` applies
it before paint to avoid a flash. The decorative shelf, perch, peek, footer, and
corner mascots were removed. The store has its own copy of the chat with the
same toggle and the same `ketamine.mascots` preference, so one site's choice
carries to the other.

## Preview locally

The site is static, but browsers block API requests from `file://` pages. Use a
local server:

```bash
# Python 3
python -m http.server 8080

# or Node.js
npx serve .
```

Then open <http://localhost:8080>.

## Deploy to GitHub Pages

1. Push the repository to GitHub.
2. Open **Settings - Pages**.
3. Set **Source** to **GitHub Actions**.
4. Push to `main`, or run the **Deploy to GitHub Pages** workflow manually.

The workflow deploys the repository root as-is. No npm install or build step is
required.

For a custom domain such as `ketamine.cc`, add it under **Settings - Pages -
Custom domain** and point the DNS records at GitHub Pages.

## Project structure

```text
.
├── index.html                  Game grid
├── game.html                   Live offset page
├── api.html                    Public offsets API documentation
├── API.md                      Developer API reference
├── 404.html                    Not-found page
├── api/v1/                     Generated offsets API (index, latest, offsets)
├── data/
│   ├── kitty/
│   │   ├── kitty-catalog.json  Mirrored KittyHook catalog
│   │   └── kitty-<slug>.json   Mirrored KittyHook dumps (11 games)
│   ├── roblox.json             Mirrored imtheo external Roblox dump
│   ├── roblox-meta.json        Build, publish time, and count for the external dump
│   ├── roblox-internal.json    Mirrored JustValkz internal Roblox dump
│   ├── roblox-internal-meta.json  Build, publish time, and count for the internal dump
│   ├── robrun.json             Compact Rob Run field-offset mirror
│   ├── robrun-meta.json        Build, publish time, and count for Rob Run
│   ├── dayz.json               Structured DayZ symbol/struct/event mirror
│   ├── dayz-meta.json          Build, publish time, and count for DayZ
│   ├── fortnite.json           Compact Fortnite field-offset mirror
│   └── fortnite-meta.json      Build, publish time, and count for Fortnite
├── assets/
│   ├── css/styles.css          Full stylesheet and Minecraftia face
│   ├── css/api.css             Offsets API docs page styles
│   ├── fonts/Minecraftia.woff  Self-hosted UI font
│   ├── icons/                  Transparent game icons
│   ├── mascots/                Mascot cutouts (only the chat launcher is used)
│   ├── favicon.png             Page-tab icon
│   └── js/
│       ├── config.js           Curated catalog, allowlist, and brand colors
│       ├── api.js              KittyHook + Dumpspace + imtheo + Valkz + mirror clients
│       ├── site.js             Rendering, search, tabs, tilt, and downloads
│       ├── mascot-boot.js      Pre-paint mascot preference
│       └── mascot-chat.js      Keta chat UI and intents
├── .github/
│   ├── scripts/build_roblox_meta.py
│   ├── scripts/build_roblox_internal.py
│   ├── scripts/build_robrun_mirror.py
│   ├── scripts/build_dayz_mirror.py
│   ├── scripts/build_offsets_api.js  Builds api/v1 from the committed mirrors
│   └── workflows/
│       ├── pages.yml           GitHub Pages deployment
│       ├── roblox-mirror.yml   Roblox external + internal mirror every ten minutes
│       ├── robrun-mirror.yml   Compact Rob Run mirror, checked every thirty minutes
│       ├── kitty-mirror.yml    KittyHook catalog + dump mirror, checked twice an hour
│       ├── dayz-mirror.yml     DayZ cache mirror, checked every six hours
│       ├── fortnite-mirror.yml Compact Fortnite mirror, checked every ten minutes
│       └── offsets-api.yml     Offsets API rebuild, twice an hour
└── site.webmanifest
```

## Icons

- **Rust** - 1024px radiation mark extracted into a clean transparent mask
- **Valorant, Counter-Strike 2, Apex Legends** - local transparent marks
- **Fortnite, Roblox, FiveM** - Simple Icons
- **Overwatch 2** - Overwatch circle logo (Wikimedia Commons)
- **Blood Strike, Rob Run** - official wordmarks from SteamGridDB
- **DayZ** - official Steam wordmark, trimmed to its transparent bounds
- **Wardogs** - wolf mark cropped from the official logo
- **Retrac** - local lettermark
- **Deadlock** - official wordmark from playdeadlock.com
- **Arc Raiders** - official wordmark from arcraiders.com
- **Dumpspace titles** - transparent Steam store logos, with Grounded 2's mark
  from Obsidian's official site

Logos render in their official colors on the brand-tinted cards. Lethal
Company's black stamp is rendered white so it stays readable on the dark
background. Any future catalog addition without a custom icon still falls back
to a generated lettermark. Game names, logos, and trademarks belong to their
respective owners. This project is not affiliated with any game developer or
publisher.

## Notes

- Offsets change with every game update. A dated dump is a reference, not a
  guarantee.
- The `LATEST` marker is based on the API, Dumpspace, or imtheo publish
  timestamp, not on a verified patch check. The game page's live-build badge is
  the patch check.
- Dumpspace class and struct data is large (often tens of thousands of fields).
  Opening a game page can therefore download several megabytes before the
  database and download menu are ready.
