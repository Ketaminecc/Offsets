# Ketamine.cc

A static, three-column game-offset index for GitHub Pages. The interface uses
the self-hosted Minecraftia pixel font; offset names, values, groups, and other
code-like data stay monospace. The homepage includes instant game search in the
header.

## Live data

The site reads the public KittyHook API at runtime:

- Catalog: `https://offsets.kittyhook.vip/api/games`
- Offsets: `https://offsets.kittyhook.vip/games/<slug>/offsets.json`

No offsets are bundled in this repository. The homepage reads the catalog to
show a `LATEST` marker (an update within 14 days) or the last update date, and
each game page fetches its own JSON dump.

The normalizer flattens every dump into readable sections. Nested schemas are
split into smaller groups, and large groups render in batches so a multi-megabyte
dump such as Deadlock stays responsive.

## Catalog

Every game currently returned by KittyHook lives in
[`assets/js/config.js`](assets/js/config.js):

```js
{ slug: "rust", name: "Rust", icon: "assets/icons/rust.png" }
```

The homepage also compares the live catalog against that list. Any new KittyHook
game is appended automatically with a lettermark icon, so the index keeps up
without a code change. Adding a custom transparent icon and an `iconWide` flag
for a wordmark is optional.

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
├── 404.html                    Not-found page
├── assets/
│   ├── css/styles.css          Full stylesheet and Minecraftia face
│   ├── fonts/Minecraftia.woff  Self-hosted UI font
│   ├── icons/                  Transparent game icons
│   ├── favicon.png             Page-tab icon
│   └── js/
│       ├── config.js           Curated catalog
│       ├── api.js              KittyHook client and normalizer
│       └── site.js             Rendering, search, and copy
├── .github/workflows/pages.yml GitHub Pages deployment
└── site.webmanifest
```

## Icons

- **Rust** - 1024px radiation mark extracted into a clean transparent mask
- **Valorant, Counter-Strike 2, Apex Legends** - local transparent marks
- **Fortnite, Roblox, FiveM** - Simple Icons
- **Overwatch 2** - Overwatch circle logo (Wikimedia Commons)
- **Deadlock** - official Steam store logo
- **Blood Strike, Rob Run** - official wordmarks from SteamGridDB
- **Wardogs** - wolf mark cropped from the official logo
- **Retrac** - local lettermark

Game names, logos, and trademarks belong to their respective owners. This
project is not affiliated with any game developer or publisher.

## Notes

- Offsets change with every game update. A dated dump is a reference, not a
  guarantee.
- The `LATEST` marker is based on the API timestamp, not on a verified patch
  check.
