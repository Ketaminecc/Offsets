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

function compactSections(sections) {
  return sections.map((section) => ({
    key: section.key,
    title: section.title,
    pathPrefix: section.key === "general" && section.title === "General" ? "" : `${section.title}.`,
    offsets: Object.fromEntries(section.fields.map((field) => [field.name, field.value]))
  }));
}

function countNumeric(sections) {
  return sections.reduce(
    (total, section) => total + section.fields.filter((field) => field.decimal !== null && field.decimal !== undefined).length,
    0
  );
}

function makeGame({ slug, name, source, result }) {
  const sections = compactSections(result.sections);
  if (!sections.length) return null;

  return {
    slug,
    name,
    build: result.build || "",
    updatedAt: result.updatedAt || "",
    engine: result.engine || "",
    source,
    sections,
    offsetCount: result.total,
    numericCount: countNumeric(result.sections),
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

    const dumpPath = `data/kitty/kitty-${slug}.json`;
    if (!exists(dumpPath)) continue;

    const normalized = normalizeOffsets(readJSON(dumpPath), {
      slug,
      name: String(entry.name || "")
    });

    const game = makeGame({
      slug,
      name: String(entry.name || normalized.name || slug),
      source: "kittyhook",
      result: normalized
    });

    if (game) games.push(game);
  }

  return games;
}

function loadMirrorGame({ slug, name, engine, source, dataPath, metaPath, wrapOffsets }) {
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

  return makeGame({ slug, name, source, result });
}

function loadExtraGames() {
  const games = [
    loadMirrorGame({
      slug: "roblox",
      name: "Roblox",
      engine: "Roblox",
      source: "imtheo",
      dataPath: "data/roblox.json",
      metaPath: "data/roblox-meta.json",
      wrapOffsets: true
    }),
    loadMirrorGame({
      slug: "roblox-internal",
      name: "Roblox (Internal)",
      engine: "Roblox",
      source: "justvalkz",
      dataPath: "data/roblox-internal.json",
      metaPath: "data/roblox-internal-meta.json",
      wrapOffsets: true
    }),
    loadMirrorGame({
      slug: "robrun",
      name: "Rob Run",
      engine: "Unity",
      source: "kittyhook",
      dataPath: "data/robrun.json",
      metaPath: "data/robrun-meta.json"
    }),
    loadMirrorGame({
      slug: "dayz",
      name: "DayZ",
      engine: "Enfusion",
      source: "dayz-data",
      dataPath: "data/dayz.json",
      metaPath: "data/dayz-meta.json"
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
      source: game.source,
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
      source: game.source,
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
      source: game.source,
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
