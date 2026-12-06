/*
 * Builds the public Ketamine.cc offsets API from the committed mirrors.
 *
 * The site already normalizes every dump in assets/js/api.js. This script
 * loads that same code in Node, so /api/v1 and the UI always describe offsets
 * identically. Every output is deterministic: a rebuild only changes files
 * when the underlying dump or metadata changes.
 */

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "api", "v1");
const SCHEMA_VERSION = 1;
const DOCS_URL = "https://www.ketaminecc.website/Offsets/api.html";

// api.js and config.js are browser scripts. Give them the globals they touch
// at load time; no network calls happen during this build.
global.window = {
  KETAMINE_CONFIG: {},
  location: { href: "https://www.ketaminecc.website/Offsets/" },
  setTimeout,
  clearTimeout
};

require(path.join(ROOT, "assets", "js", "config.js"));
require(path.join(ROOT, "assets", "js", "api.js"));

const config = global.window.KETAMINE_CONFIG;
const normalizeOffsets = global.window.KETAMINE_API.normalizeOffsets;

function readJSON(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), "utf8"));
}

function exists(relativePath) {
  return fs.existsSync(path.join(ROOT, relativePath));
}

const PROVENANCE_NAMES = new Set([
  "source",
  "provider",
  "website",
  "discord",
  "dumper",
  "dumpedby",
  "author",
  "credit",
  "credits"
]);

// Raw dumps can carry provider metadata alongside real fields. Never publish
// it: keep numeric fields named "source" (real offsets), drop string branding.
function isProvenanceField(field) {
  const leaf = String(field.name).split(".").pop().toLowerCase();
  if (!PROVENANCE_NAMES.has(leaf)) return false;

  const value = String(field.value).trim();
  if (/^0x[0-9a-f]+$/i.test(value)) return false;
  if (/^-?\d+$/.test(value)) return false;
  return value !== "true" && value !== "false";
}

function compactSections(sections) {
  return sections
    .map((section) => {
      const offsets = {};
      for (const field of section.fields) {
        if (isProvenanceField(field)) continue;
        offsets[field.name] = field.value;
      }

      return {
        key: section.key,
        title: section.title,
        pathPrefix: section.key === "general" && section.title === "General" ? "" : `${section.title}.`,
        offsets
      };
    })
    .filter((section) => Object.keys(section.offsets).length > 0);
}

function countOffsets(sections) {
  return sections.reduce((total, section) => total + Object.keys(section.offsets).length, 0);
}

function isNumericValue(value) {
  const text = String(value).trim();
  if (/^0x[0-9a-f]+$/i.test(text)) return Number.isSafeInteger(Number.parseInt(text, 16));
  if (/^-?\d+$/.test(text)) return Number.isSafeInteger(Number(text));
  return false;
}

function countNumeric(sections) {
  return sections.reduce(
    (total, section) => total + Object.values(section.offsets).filter(isNumericValue).length,
    0
  );
}

function makeGame({ slug, name, result }) {
  const sections = compactSections(result.sections);
  if (!sections.length) return null;

  return {
    slug,
    name,
    build: result.build || "",
    updatedAt: result.updatedAt || "",
    engine: result.engine || "",
    sections,
    offsetCount: countOffsets(sections),
    numericCount: countNumeric(sections),
    sectionCount: sections.length
  };
}

function loadKittyGames() {
  const catalogPath = "data/kitty/kitty-catalog.json";
  if (!exists(catalogPath)) return [];

  const catalog = readJSON(catalogPath);
  const games = [];

  for (const entry of catalog.games || []) {
    const slug = String(entry.slug || "").toLowerCase();
    if (!slug) continue;

    // Fortnite has a dedicated compact mirror with a newer build; use it when
    // present and keep the older catalog dump only as a fallback.
    if (slug === "fortnite" && exists("data/fortnite.json")) continue;

    const dumpPath = `data/kitty/kitty-${slug}.json`;
    if (!exists(dumpPath)) continue;

    const normalized = normalizeOffsets(readJSON(dumpPath), {
      slug,
      name: String(entry.name || "")
    });

    const game = makeGame({
      slug,
      name: String(entry.name || normalized.name || slug),
      result: normalized
    });

    if (game) games.push(game);
  }

  return games;
}

function loadMirrorGame({ slug, name, engine, dataPath, metaPath, wrapOffsets }) {
  if (!exists(dataPath)) return null;

  const raw = readJSON(dataPath);
  const meta = exists(metaPath) ? readJSON(metaPath) : {};
  const sourceData = wrapOffsets ? { Offsets: raw.Offsets } : raw;
  const result = normalizeOffsets(sourceData, {
    name,
    engine,
    build: meta.build || raw.Build || raw["Roblox Version"] || "",
    updatedAt: meta.updatedAt || ""
  });

  return makeGame({ slug, name, result });
}

function loadExtraGames() {
  const games = [
    loadMirrorGame({
      slug: "roblox",
      name: "Roblox",
      engine: "Roblox",
      dataPath: "data/roblox.json",
      metaPath: "data/roblox-meta.json",
      wrapOffsets: true
    }),
    loadMirrorGame({
      slug: "roblox-internal",
      name: "Roblox (Internal)",
      engine: "Roblox",
      dataPath: "data/roblox-internal.json",
      metaPath: "data/roblox-internal-meta.json",
      wrapOffsets: true
    }),
    loadMirrorGame({
      slug: "robrun",
      name: "Rob Run",
      engine: "Unity",
      dataPath: "data/robrun.json",
      metaPath: "data/robrun-meta.json"
    }),
    loadMirrorGame({
      slug: "dayz",
      name: "DayZ",
      engine: "Enfusion",
      dataPath: "data/dayz.json",
      metaPath: "data/dayz-meta.json"
    }),
    loadMirrorGame({
      slug: "fortnite",
      name: "Fortnite",
      engine: "Unreal Engine 5",
      dataPath: "data/fortnite.json",
      metaPath: "data/fortnite-meta.json"
    })
  ];

  return games.filter(Boolean);
}

function orderedGames(games) {
  const bySlug = new Map(games.map((game) => [game.slug, game]));
  const order = Array.isArray(config.games) ? config.games.map((game) => game.slug) : [];
  const ordered = [];

  for (const slug of order) {
    const game = bySlug.get(slug);
    if (!game) continue;
    ordered.push(game);
    bySlug.delete(slug);

    // Keep the internal Roblox tab next to the external one.
    if (slug === "roblox" && bySlug.has("roblox-internal")) {
      ordered.push(bySlug.get("roblox-internal"));
      bySlug.delete("roblox-internal");
    }
  }

  for (const game of bySlug.values()) ordered.push(game);
  return ordered;
}

function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function writeIfChanged(file, content) {
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === content) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return true;
}

function timestamp(value) {
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function build() {
  const games = orderedGames(loadKittyGames().concat(loadExtraGames()));
  if (!games.length) throw new Error("No offset mirrors were readable; refusing to publish an empty API.");

  const gamesDir = path.join(OUT, "games");
  const wanted = new Set(games.map((game) => game.slug));
  let changed = 0;

  // Remove dumps for games that disappeared from the catalog.
  if (fs.existsSync(gamesDir)) {
    for (const entry of fs.readdirSync(gamesDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || wanted.has(entry.name)) continue;
      fs.rmSync(path.join(gamesDir, entry.name), { recursive: true, force: true });
      changed += 1;
    }
  }

  const summaries = [];

  for (const game of games) {
    const offsets = {
      api: "ketamine-offsets",
      schemaVersion: SCHEMA_VERSION,
      slug: game.slug,
      name: game.name,
      build: game.build,
      updatedAt: game.updatedAt,
      engine: game.engine,
      offsetCount: game.offsetCount,
      numericCount: game.numericCount,
      sectionCount: game.sectionCount,
      sections: game.sections
    };

    const offsetsJson = json(offsets);
    const sha256 = crypto.createHash("sha256").update(offsetsJson, "utf8").digest("hex");
    const size = Buffer.byteLength(offsetsJson, "utf8");
    const urls = {
      offsets: `games/${game.slug}/offsets.json`,
      latest: `games/${game.slug}/latest.json`
    };

    if (writeIfChanged(path.join(OUT, urls.offsets), offsetsJson)) changed += 1;

    const latest = {
      api: "ketamine-offsets",
      schemaVersion: SCHEMA_VERSION,
      slug: game.slug,
      name: game.name,
      build: game.build,
      updatedAt: game.updatedAt,
      engine: game.engine,
      offsetCount: game.offsetCount,
      numericCount: game.numericCount,
      sectionCount: game.sectionCount,
      sha256,
      size,
      urls: { offsets: urls.offsets }
    };

    if (writeIfChanged(path.join(OUT, urls.latest), json(latest))) changed += 1;

    summaries.push({
      slug: game.slug,
      name: game.name,
      build: game.build,
      updatedAt: game.updatedAt,
      engine: game.engine,
      offsetCount: game.offsetCount,
      numericCount: game.numericCount,
      sectionCount: game.sectionCount,
      sha256,
      size,
      urls
    });
  }

  const asOf = games.reduce((newest, game) => {
    return timestamp(game.updatedAt) > timestamp(newest) ? game.updatedAt : newest;
  }, "");

  const index = {
    api: "ketamine-offsets",
    schemaVersion: SCHEMA_VERSION,
    docs: DOCS_URL,
    asOf,
    gameCount: summaries.length,
    games: summaries
  };

  if (writeIfChanged(path.join(OUT, "index.json"), json(index))) changed += 1;

  const totalOffsets = summaries.reduce((sum, game) => sum + game.offsetCount, 0);
  console.log(
    `Offsets API: ${summaries.length} games, ${totalOffsets.toLocaleString("en-US")} offsets, ` +
      `${changed} file${changed === 1 ? "" : "s"} changed.`
  );
  for (const game of summaries) {
    console.log(
      `  ${game.slug.padEnd(16)} ${String(game.offsetCount).padStart(6)} offsets  ` +
        `${String(game.size).padStart(8)} bytes  build=${game.build || "unknown"}`
    );
  }
}

build();
