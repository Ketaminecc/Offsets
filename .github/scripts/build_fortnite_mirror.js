"use strict";

/*
 * Build the compact Fortnite mirror from a field-offset JSON dump and its
 * README metadata. The output is deterministic: unchanged input produces no
 * file changes, so the mirror workflow only commits when a real offset or
 * build change appears.
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const SECTION_TITLES = {
  core: "Core",
  player: "Player",
  weapon: "Weapon",
  aim: "Aim",
  loot: "Loot",
  pickup: "Pickup"
};

const MIN_OFFSETS = 40;

function fail(message) {
  console.error(`build_fortnite_mirror: ${message}`);
  process.exit(1);
}

function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJSON(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function parseBuild(readme) {
  const match = String(readme || "").match(
    /\|\s*\*\*Status\*\*\s*\|\s*([^|\r\n]+)\|/
  );
  if (!match) return "";
  return match[1].trim().replace(/^Fortnite\+Release-/, "").trim();
}

function main() {
  const [rawPath, readmePath, outPath, metaPath] = process.argv.slice(2);
  if (!rawPath || !readmePath || !outPath || !metaPath) {
    fail(
      "usage: build_fortnite_mirror.js <offsets.json> <README.md> <fortnite.json> <fortnite-meta.json>"
    );
  }

  const raw = readJSON(rawPath);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    fail("offsets.json is not an object");
  }

  const sections = {};
  let count = 0;

  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;

    const title = SECTION_TITLES[key] || key.charAt(0).toUpperCase() + key.slice(1);
    const offsets = {};

    for (const [name, field] of Object.entries(value)) {
      if (field === null || field === undefined || field === "") continue;
      if (typeof field === "object") continue;
      offsets[name] = String(field);
    }

    if (!Object.keys(offsets).length) continue;
    sections[title] = offsets;
    count += Object.keys(offsets).length;
  }

  if (count < MIN_OFFSETS) {
    fail(`only ${count} offsets were extracted; keeping the previous mirror`);
  }
  if (!sections.Core || !sections.Core.UWORLD || !sections.Core.gEngine) {
    fail("core.UWORLD or core.gEngine is missing; keeping the previous mirror");
  }

  const existingMeta = fs.existsSync(metaPath) ? readJSON(metaPath) : null;
  const readme = fs.existsSync(readmePath) ? fs.readFileSync(readmePath, "utf8") : "";
  const build =
    parseBuild(readme) || String((existingMeta && existingMeta.build) || "").trim();
  if (!build) fail("could not determine the Fortnite build");

  const fingerprint = crypto
    .createHash("sha256")
    .update(JSON.stringify({ build, sections }))
    .digest("hex");

  if (existingMeta && existingMeta.fingerprint === fingerprint) {
    console.log(`Fortnite mirror unchanged (${build}, ${count} offsets).`);
    return;
  }

  const updatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const data = {
    Game: "Fortnite",
    Build: build,
    Engine: "Unreal Engine 5",
    UpdatedAt: updatedAt,
    ...sections
  };
  const meta = {
    format: 1,
    game: "Fortnite",
    build,
    updatedAt,
    count,
    fingerprint
  };

  writeJSON(outPath, data);
  writeJSON(metaPath, meta);
  console.log(`Fortnite mirror updated (${build}, ${count} offsets).`);
}

main();
