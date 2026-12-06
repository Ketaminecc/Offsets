/*
 * Ketamine.cc
 * Offset API client and normalizer.
 *
 * The dumps are nested differently from game to game, so every response is
 * flattened into a list of code-like leaves and then grouped into readable
 * sections. Large groups are split one level deeper (Deadlock's schema dump is
 * several megabytes) and the UI renders one chunk at a time.
 */

(function () {
  "use strict";

  const config = window.KETAMINE_CONFIG || {};
  const API_BASE = String(config.apiBase || "https://offsets.kittyhook.vip").replace(/\/+$/, "") + "/";
  const DUMPSPACE_BASE =
    String(config.dumpspaceBase || "https://raw.githubusercontent.com/Spuckwaffel/dumpspace/refs/heads/main/").replace(
      /\/+$/,
      ""
    ) + "/";
  const DUMPSPACE_ENGINES = {
    "Unreal-Engine-5": "UE5",
    "Unreal-Engine-4": "UE4",
    "Unreal-Engine-3": "UE3",
    "Unity-Engine": "Unity",
    "Source-Engine": "Source"
  };

  // imtheo blocks browser requests with CORS, so a scheduled workflow mirrors
  // its JSON into the site. The mirror is still pulled from the live source.
  const ROBLOX_MIRROR = "data/roblox.json";
  const ROBLOX_MIRROR_META = "data/roblox-meta.json";
  const ROBLOX_INTERNAL_MIRROR = "data/roblox-internal.json";
  const ROBLOX_INTERNAL_MIRROR_META = "data/roblox-internal-meta.json";
  const ROBLOX_LIVE_VERSION =
    "https://clientsettingscdn.roblox.com/v2/client-version/WindowsPlayer";
  // Rob Run's live dump is ~110 MB. The mirror workflow extracts only the
  // game's own field offsets, so never fall back to the live class dump.
  const ROBRUN_MIRROR = "data/robrun.json";
  const ROBRUN_MIRROR_META = "data/robrun-meta.json";
  const DAYZ_MIRROR = "data/dayz.json";
  const DAYZ_MIRROR_META = "data/dayz-meta.json";
  const FORTNITE_MIRROR = "data/fortnite.json";
  const FORTNITE_MIRROR_META = "data/fortnite-meta.json";
  // KittyHook now challenges datacenter traffic (and sometimes browsers) with
  // a Cloudflare managed challenge. A scheduled workflow mirrors the catalog
  // and each compact dump into the site, so pages keep working through it.
  const KITTY_CATALOG_MIRROR = "data/kitty/kitty-catalog.json";
  const KITTY_DUMP_MIRROR = "data/kitty/kitty-";

  const META_KEYS = new Set([
    "game",
    "build",
    "updatedat",
    "provider",
    "process",
    "engine",
    "count",
    "version",
    "website",
    "anticheat",
    "totalclasses",
    "totaloffsets"
  ]);

  const UNWRAP_KEYS = new Set(["offsets", "categories"]);
  const SECTION_SPLIT = 1200;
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

  function isProvenanceLeaf(leaf) {
    const name = String(leaf.path[leaf.path.length - 1] || "").toLowerCase();
    if (!PROVENANCE_NAMES.has(name)) return false;

    const value = String(leaf.value).trim();
    if (/^0x[0-9a-f]+$/i.test(value)) return false;
    if (/^-?\d+$/.test(value)) return false;
    return value !== "true" && value !== "false";
  }

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function resolvePath(path) {
    if (/^https?:\/\//i.test(path)) return path;
    return new URL(String(path).replace(/^\/+/, ""), API_BASE).href;
  }

  function siteUrl(path) {
    return new URL(String(path).replace(/^\/+/, ""), window.location.href).href;
  }

  function canonicalName(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\([^)]*\)/g, " ")
      .replace(/\b(?:chapter|season)\s+\d+\b/g, " ")
      .replace(/\b(?:client|gamepass|game pass|epic|steam|android|ios)\b/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function msToIso(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? new Date(number).toISOString() : "";
  }

  // imtheo writes "HH:mm DD/MM/YYYY". It has no zone; only used as a fallback
  // when the versions feed is unavailable.
  function parseImtheoDate(value) {
    const match = String(value || "")
      .trim()
      .match(/^(\d{1,2}):(\d{2})\s+(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!match) return "";

    const [, hours, minutes, day, month, year] = match;
    const date = new Date(
      Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes))
    );
    return Number.isNaN(date.getTime()) ? "" : date.toISOString();
  }

  function dumpspaceAllowList() {
    const allowed = new Map();
    const definitions = Array.isArray(config.dumpspaceGames) ? config.dumpspaceGames : [];

    for (const item of definitions) {
      const definition = typeof item === "string" ? { name: item } : item;
      if (!definition || typeof definition !== "object") continue;

      const fallback = Array.isArray(definition.match) ? definition.match[0] : definition.match;
      const name = String(definition.name || fallback || "").trim();
      const key = canonicalName(name);
      if (!name || !key) continue;

      const matches = Array.isArray(definition.match)
        ? definition.match
        : definition.match
          ? [definition.match]
          : [name];

      for (const match of matches) {
        const matchKey = canonicalName(match);
        if (!matchKey) continue;

        allowed.set(matchKey, {
          key,
          name,
          colors: definition.colors,
          icon: definition.icon,
          iconWide: definition.iconWide
        });
      }
    }

    return allowed;
  }

  function freshUrl(url) {
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}_=${Date.now()}`;
  }

  async function fetchJSON(url) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30000);

    try {
      const response = await fetch(freshUrl(url), {
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: controller.signal
      });

      if (!response.ok) {
        const error = new Error(`${url} returned HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }

      return await response.json();
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function fetchGzipJSON(url) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 60000);

    try {
      const response = await fetch(freshUrl(url), {
        cache: "no-store",
        signal: controller.signal
      });

      if (!response.ok) {
        const error = new Error(`${url} returned HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }

      if (typeof DecompressionStream !== "function") {
        throw new Error("This browser cannot decompress Dumpspace dumps.");
      }

      const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
      const text = await new Response(stream).text();
      return JSON.parse(text);
    } finally {
      window.clearTimeout(timer);
    }
  }

  function metaKey(key) {
    return String(key).toLowerCase().replace(/[\s_-]+/g, "");
  }

  function scalarToText(value) {
    if (typeof value === "number") {
      if (Number.isFinite(value) && Number.isInteger(value)) {
        return `0x${value.toString(16).toUpperCase()}`;
      }
      return String(value);
    }
    if (typeof value === "boolean") return value ? "true" : "false";
    return String(value);
  }

  function scalarToDecimal(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return Number.isSafeInteger(value) ? value : null;
    }

    const text = String(value == null ? "" : value).trim();
    if (/^0x[0-9a-f]+$/i.test(text)) {
      const parsed = Number.parseInt(text, 16);
      return Number.isSafeInteger(parsed) ? parsed : null;
    }
    if (/^-?\d+$/.test(text)) {
      const parsed = Number(text);
      return Number.isSafeInteger(parsed) ? parsed : null;
    }

    return null;
  }

  function readMeta(source, key) {
    if (!isObject(source)) return "";
    const wanted = metaKey(key);

    for (const [name, value] of Object.entries(source)) {
      if (metaKey(name) !== wanted) continue;
      if (typeof value === "string" || typeof value === "number") {
        return String(value).trim();
      }
    }

    return "";
  }

  function collectLeaves(node, path, out, isRoot) {
    if (Array.isArray(node)) {
      node.forEach((value, index) => collectLeaves(value, path.concat(`[${index}]`), out, false));
      return;
    }

    if (isObject(node)) {
      const hasCategories =
        isRoot &&
        Object.entries(node).some(
          ([key, value]) => metaKey(key) === "categories" && isObject(value)
        );
      const hasOffsets =
        isRoot &&
        Object.entries(node).some(
          ([key, value]) => metaKey(key) === "offsets" && isObject(value)
        );

      for (const [key, value] of Object.entries(node)) {
        const normalizedKey = metaKey(key);

        if (isRoot && META_KEYS.has(normalizedKey)) continue;
        if (isRoot && normalizedKey === "offsets" && hasCategories) continue;
        if (isRoot && normalizedKey === "classes" && hasOffsets && !isObject(value)) continue;

        if (path.length === 0 && key.includes("::")) {
          const separator = key.indexOf("::");
          const group = key.slice(0, separator);
          const field = key.slice(separator + 2);

          if (group && field) {
            collectLeaves(value, [group, field], out, false);
            continue;
          }
        }

        if (isRoot && UNWRAP_KEYS.has(normalizedKey)) {
          collectLeaves(value, path, out, false);
        } else {
          collectLeaves(value, path.concat(key), out, false);
        }
      }
      return;
    }

    if (node === null || node === undefined || node === "") return;
    out.push({ path, value: node });
  }

  function uniqueId(title, used) {
    const base =
      String(title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "group";
    let id = base;
    let suffix = 2;

    while (used.has(id)) {
      id = `${base}-${suffix}`;
      suffix += 1;
    }

    used.add(id);
    return id;
  }

  function makeSection(key, title, entries, depth, usedIds) {
    const seen = new Set();
    const fields = [];

    for (const entry of entries) {
      const name = entry.path.slice(depth).join(".");
      if (!name || seen.has(name)) continue;
      seen.add(name);

      const value = scalarToText(entry.value);
      const path = entry.path.join(".");
      fields.push({
        name,
        value,
        decimal: scalarToDecimal(entry.value),
        path,
        namespace: title,
        section: title,
        search: `${title} ${path} ${name} ${value}`.toLowerCase()
      });
    }

    return {
      id: uniqueId(title, usedIds),
      key,
      title,
      fields
    };
  }

  function normalizeOffsets(raw, meta) {
    const extra = meta || {};
    const collected = [];
    collectLeaves(raw, [], collected, true);
    const leaves = collected.filter((leaf) => !isProvenanceLeaf(leaf));

    const topGroups = new Map();

    for (const leaf of leaves) {
      const key = leaf.path.length === 1 ? "" : leaf.path[0];
      if (!topGroups.has(key)) topGroups.set(key, []);
      topGroups.get(key).push(leaf);
    }

    const usedIds = new Set();
    const sections = [];

    for (const [key, entries] of topGroups) {
      if (!key) {
        sections.push(makeSection("general", "General", entries, 0, usedIds));
        continue;
      }

      const needsSplit =
        entries.length > SECTION_SPLIT && entries.some((entry) => entry.path.length > 2);

      if (!needsSplit) {
        sections.push(makeSection(key, key, entries, 1, usedIds));
        continue;
      }

      const subGroups = new Map();

      for (const entry of entries) {
        const subKey = entry.path.length > 2 ? entry.path[1] : "";
        if (!subGroups.has(subKey)) subGroups.set(subKey, []);
        subGroups.get(subKey).push(entry);
      }

      for (const [subKey, subEntries] of subGroups) {
        if (!subKey) {
          sections.push(makeSection(key, key, subEntries, 1, usedIds));
        } else {
          const title = `${key}.${subKey}`;
          sections.push(makeSection(title, title, subEntries, 2, usedIds));
        }
      }
    }

    const total = sections.reduce((sum, section) => sum + section.fields.length, 0);

    return {
      sections,
      total,
      build: readMeta(raw, "Build") || extra.build || "",
      engine: readMeta(raw, "Engine") || extra.engine || "",
      updatedAt:
        readMeta(raw, "UpdatedAt") ||
        readMeta(raw, "Updated_At") ||
        extra.updatedAt ||
        "",
      name: readMeta(raw, "Game") || extra.name || ""
    };
  }

  function normalizeImtheoOffsets(raw, meta) {
    const extra = meta || {};
    const build = readMeta(raw, "Roblox Version") || extra.build || "";
    const updatedAt = extra.updatedAt || parseImtheoDate(readMeta(raw, "Dumped At"));

    return normalizeOffsets(
      { Offsets: isObject(raw) ? raw.Offsets : null },
      {
        name: "Roblox",
        build,
        updatedAt,
        engine: "Roblox"
      }
    );
  }

  function mapKittyGames(payload, source) {
    const games = Array.isArray(payload && payload.games) ? payload.games : [];

    return games.map((game) => ({
      slug: String(game.slug || "").toLowerCase(),
      name: String(game.name || ""),
      build: String(game.build || ""),
      updatedAt: String(game.updated_at || ""),
      offsetCount: Number(game.offset_count) || 0,
      source: source || "kittyhook",
      endpoint:
        game && game.endpoints && typeof game.endpoints.json === "string"
          ? game.endpoints.json
          : `/games/${encodeURIComponent(game.slug || "")}/offsets.json`
    }));
  }

  async function loadKittyCatalog() {
    try {
      const mirrored = await fetchJSON(siteUrl(KITTY_CATALOG_MIRROR));
      const games = mapKittyGames(mirrored, "kitty-mirror");
      if (games.length) return games;
      throw new Error("The KittyHook mirror has no games.");
    } catch (error) {
      if (error.status !== 404) {
        console.warn("Ketamine.cc: KittyHook mirror unavailable, using the live catalog.", error);
      }
      const payload = await fetchJSON(resolvePath("/api/games"));
      return mapKittyGames(payload, "kittyhook");
    }
  }

  function dumpspacePlatforms(game) {
    const platforms = Array.isArray(game.platforms) ? game.platforms : [];
    const valid = [];

    for (const platform of platforms) {
      if (!platform || typeof platform !== "object") continue;
      const location = String(platform.location || "").trim();
      const hash = String(platform.hash || "").trim().toLowerCase();
      if (!location || !/^[a-z0-9]{4,64}$/i.test(hash)) continue;
      valid.push({ location, hash, uploaded: Number(platform.uploaded) || 0 });
    }

    if (valid.length) return valid;

    // Older catalogs exposed a single location/hash at the game level.
    const location = String(game.location || "").trim();
    const hash = String(game.hash || "").trim().toLowerCase();
    if (!location || !/^[a-z0-9]{4,64}$/i.test(hash)) return [];
    return [{ location, hash, uploaded: Number(game.uploaded) || 0 }];
  }

  function dumpspaceDirectory(engineFolder, location) {
    const path = String(location || "")
      .split("/")
      .filter(Boolean)
      .map((part) => encodeURIComponent(part))
      .join("/");
    return `Games/${encodeURIComponent(engineFolder)}/${path}/`;
  }

  async function loadDumpspaceCatalog() {
    const allowed = dumpspaceAllowList();
    if (!allowed.size) return [];

    const payload = await fetchJSON(DUMPSPACE_BASE + "Games/GameList.json");
    const games = Array.isArray(payload && payload.games) ? payload.games : [];
    const byName = new Map();

    for (const game of games) {
      if (!game || typeof game !== "object") continue;

      const name = String(game.name || "").trim();
      const engineFolder = String(game.engine || "").trim();
      if (!name || !engineFolder) continue;

      const match = allowed.get(canonicalName(name));
      if (!match) continue;

      const platforms = dumpspacePlatforms(game);
      if (!platforms.length) continue;

      platforms.sort((first, second) => second.uploaded - first.uploaded);
      const primary = platforms[0];
      const engine = DUMPSPACE_ENGINES[engineFolder] || engineFolder;
      const directories = platforms.map((platform) =>
        dumpspaceDirectory(engineFolder, platform.location)
      );
      const directory = directories[0];
      let entry = byName.get(match.key);

      if (!entry) {
        entry = {
          slug: `ds-${primary.hash}`,
          name: match.name,
          colors: match.colors,
          icon: match.icon,
          iconWide: match.iconWide,
          engine,
          uploaded: primary.uploaded,
          directory,
          directories
        };
        byName.set(match.key, entry);
        continue;
      }

      if (primary.uploaded >= entry.uploaded) {
        entry.slug = `ds-${primary.hash}`;
        entry.name = match.name;
        entry.colors = match.colors;
        entry.icon = match.icon;
        entry.iconWide = match.iconWide;
        entry.engine = engine;
        entry.uploaded = primary.uploaded;
        entry.directory = directory;
        entry.directories = Array.from(new Set([...directories, ...entry.directories]));
      } else {
        entry.directories = Array.from(new Set([...entry.directories, ...directories]));
      }
    }

    return Array.from(byName.values())
      .map((entry) => ({
        slug: entry.slug,
        name: entry.name,
        build: "",
        updatedAt: msToIso(entry.uploaded),
        offsetCount: 0,
        source: "dumpspace",
        engine: entry.engine,
        colors: entry.colors,
        icon: entry.icon,
        iconWide: entry.iconWide,
        directory: entry.directory,
        directories: entry.directories
      }))
      .sort((first, second) => first.name.localeCompare(second.name));
  }

  async function loadSteamBuild(appId) {
    const id = String(appId || "").trim();
    if (!/^\d+$/.test(id)) return null;

    const payload = await fetchJSON(`https://api.steamcmd.net/v1/info/${id}`);
    const app = payload && payload.data && payload.data[id];
    const branch = app && app.depots && app.depots.branches && app.depots.branches.public;
    const buildId = branch && String(branch.buildid || "").trim();
    if (!buildId) return null;

    const updated = Number(branch.timeupdated);
    return {
      buildId,
      updatedAt: Number.isFinite(updated) && updated > 0 ? new Date(updated * 1000).toISOString() : ""
    };
  }

  async function loadMirrorMeta(path) {
    const payload = await fetchJSON(siteUrl(path));
    const build = String((payload && payload.build) || "").trim();
    const updatedAt = String((payload && payload.updatedAt) || "").trim();
    const count = Number(payload && payload.count);
    if (!build && !updatedAt) return null;
    return {
      build,
      updatedAt,
      count: Number.isFinite(count) && count > 0 ? count : 0
    };
  }

  async function loadRobloxMirrorMeta() {
    return loadMirrorMeta(ROBLOX_MIRROR_META);
  }

  async function loadRobloxVersion() {
    const payload = await fetchJSON(ROBLOX_LIVE_VERSION);
    const buildId = String((payload && payload.clientVersionUpload) || "").trim();
    if (!buildId) return null;
    return { buildId, updatedAt: "" };
  }

  async function loadCatalog() {
    const [kittyResult, dumpspaceResult, robloxResult, dayzResult, fortniteResult] =
      await Promise.allSettled([
        loadKittyCatalog(),
        loadDumpspaceCatalog(),
        loadRobloxMirrorMeta(),
        loadMirrorMeta(DAYZ_MIRROR_META),
        loadMirrorMeta(FORTNITE_MIRROR_META)
      ]);

    if (
      kittyResult.status === "rejected" &&
      dumpspaceResult.status === "rejected" &&
      robloxResult.status === "rejected" &&
      dayzResult.status === "rejected" &&
      fortniteResult.status === "rejected"
    ) {
      throw (
        kittyResult.reason ||
        dumpspaceResult.reason ||
        robloxResult.reason ||
        dayzResult.reason ||
        fortniteResult.reason
      );
    }

    const base = kittyResult.status === "fulfilled" ? kittyResult.value : [];
    const extras = dumpspaceResult.status === "fulfilled" ? dumpspaceResult.value : [];
    const seen = new Set();

    for (const game of (Array.isArray(config.games) ? config.games : []).concat(base)) {
      const key = canonicalName(game.name);
      if (key) seen.add(key);
    }

    const merged = base.concat(
      extras.filter((game) => {
        const key = canonicalName(game.name);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
    );

    const robloxMeta = robloxResult.status === "fulfilled" ? robloxResult.value : null;
    if (robloxMeta) {
      const definition = (Array.isArray(config.games) ? config.games : []).find(
        (game) => game.slug === "roblox"
      );

      let entry = merged.find((game) => game.slug === "roblox");
      if (!entry && definition) {
        entry = {
          slug: "roblox",
          name: definition.name,
          icon: definition.icon,
          iconWide: definition.iconWide,
          colors: definition.colors
        };
        merged.push(entry);
      }

      if (entry) {
        entry.build = robloxMeta.build || entry.build || "";
        entry.updatedAt = robloxMeta.updatedAt || entry.updatedAt || "";
        entry.source = "imtheo";
        entry.endpoint = ROBLOX_MIRROR;
      }
    }

    const dayzMeta = dayzResult.status === "fulfilled" ? dayzResult.value : null;
    if (dayzMeta) {
      const definition = (Array.isArray(config.games) ? config.games : []).find(
        (game) => game.slug === "dayz"
      );

      let entry = merged.find((game) => game.slug === "dayz");
      if (!entry && definition) {
        entry = {
          slug: "dayz",
          name: definition.name,
          icon: definition.icon,
          iconWide: definition.iconWide,
          colors: definition.colors
        };
        merged.push(entry);
      }

      if (entry) {
        entry.build = dayzMeta.build || entry.build || "";
        entry.updatedAt = dayzMeta.updatedAt || entry.updatedAt || "";
        entry.source = "dayz";
        entry.endpoint = DAYZ_MIRROR;
      }
    }

    const fortniteMeta = fortniteResult.status === "fulfilled" ? fortniteResult.value : null;
    if (fortniteMeta) {
      const definition = (Array.isArray(config.games) ? config.games : []).find(
        (game) => game.slug === "fortnite"
      );

      let entry = merged.find((game) => game.slug === "fortnite");
      if (!entry && definition) {
        entry = {
          slug: "fortnite",
          name: definition.name,
          icon: definition.icon,
          iconWide: definition.iconWide,
          colors: definition.colors
        };
        merged.push(entry);
      }

      if (entry) {
        entry.name = "Fortnite";
        entry.build = fortniteMeta.build || entry.build || "";
        entry.updatedAt = fortniteMeta.updatedAt || entry.updatedAt || "";
        entry.offsetCount = fortniteMeta.count || entry.offsetCount;
        entry.source = "fortnite";
        entry.endpoint = FORTNITE_MIRROR;
      }
    }

    return merged;
  }

  function parseDumpspaceClasses(payload) {
    const values = {};

    for (const entry of Array.isArray(payload && payload.data) ? payload.data : []) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;

      const className = Object.keys(entry)[0];
      const members = entry[className];
      if (!className || !Array.isArray(members)) continue;

      for (const member of members) {
        if (!member || typeof member !== "object" || Array.isArray(member)) continue;

        const memberName = Object.keys(member)[0];
        if (!memberName || memberName.startsWith("__")) continue;

        const info = member[memberName];
        if (!Array.isArray(info) || info.length < 2) continue;

        const offset = Number(info[1]);
        if (!Number.isFinite(offset)) continue;

        values[`${className}.${memberName}`] = offset;
      }
    }

    return values;
  }

  async function loadDumpspaceOffsets(meta) {
    const directories =
      Array.isArray(meta.directories) && meta.directories.length
        ? meta.directories
        : meta.directory
          ? [meta.directory]
          : [];
    let lastError = null;
    let raw = null;
    let usedDirectory = "";

    for (const directory of directories) {
      try {
        raw = await fetchGzipJSON(DUMPSPACE_BASE + directory + "OffsetsInfo.json.gz");
        usedDirectory = directory;
        break;
      } catch (error) {
        lastError = error;
        if (error.status !== 404) throw error;
      }
    }

    if (!raw) throw lastError || new Error("No Dumpspace offsets were published for this game.");

    const [classesPayload, structsPayload] = await Promise.all([
      fetchGzipJSON(DUMPSPACE_BASE + usedDirectory + "ClassesInfo.json.gz").catch(() => null),
      fetchGzipJSON(DUMPSPACE_BASE + usedDirectory + "StructsInfo.json.gz").catch(() => null)
    ]);
    const classes = parseDumpspaceClasses(classesPayload);
    const structs = parseDumpspaceClasses(structsPayload);
    const values = {};

    for (const item of Array.isArray(raw.data) ? raw.data : []) {
      if (!Array.isArray(item) || item.length < 2) continue;

      const name = String(item[0] || "").trim();
      if (!name) continue;

      const value = item[1];
      if (/^(?:INDEX_|Dumper$)/i.test(name) || typeof value !== "number" || !Number.isFinite(value)) {
        values[name] = String(value);
      } else {
        values[name] = `0x${Math.trunc(value).toString(16).toUpperCase()}`;
      }
    }

    const updatedAt = msToIso(raw.updated_at) || meta.updatedAt || "";
    const dump = { Offsets: values };

    if (Object.keys(classes).length) dump.Classes = classes;
    if (Object.keys(structs).length) dump.Structs = structs;

    return normalizeOffsets(dump, {
      name: meta.name,
      updatedAt,
      build: "",
      engine: meta.engine || ""
    });
  }

  async function loadImtheoOffsets(meta) {
    try {
      const [raw, mirrorMeta] = await Promise.all([
        fetchJSON(siteUrl(meta.mirror || ROBLOX_MIRROR)),
        fetchJSON(siteUrl(meta.mirrorMeta || ROBLOX_MIRROR_META)).catch(() => null)
      ]);

      if (!isObject(raw) || !isObject(raw.Offsets)) {
        throw new Error("The Roblox mirror did not contain any offsets.");
      }

      return normalizeImtheoOffsets(raw, {
        build: mirrorMeta && mirrorMeta.build,
        updatedAt: mirrorMeta && mirrorMeta.updatedAt
      });
    } catch (error) {
      console.warn("Ketamine.cc: Roblox mirror unavailable, falling back to KittyHook.", error);
      return loadKittyOffsets("roblox", null, meta);
    }
  }

  async function loadValkzOffsets(meta) {
    const [raw, mirrorMeta] = await Promise.all([
      fetchJSON(siteUrl(meta.mirror || ROBLOX_INTERNAL_MIRROR)),
      fetchJSON(siteUrl(meta.mirrorMeta || ROBLOX_INTERNAL_MIRROR_META)).catch(() => null)
    ]);

    if (!isObject(raw) || !isObject(raw.Offsets)) {
      throw new Error("The internal Roblox mirror did not contain any offsets.");
    }

    return normalizeImtheoOffsets(raw, {
      build: mirrorMeta && mirrorMeta.build,
      updatedAt: mirrorMeta && mirrorMeta.updatedAt
    });
  }

  async function loadMirrorOffsets(meta, options) {
    const settings = options || {};
    const [raw, mirrorMeta] = await Promise.all([
      fetchJSON(siteUrl(meta.mirror || settings.mirror)),
      fetchJSON(siteUrl(meta.mirrorMeta || settings.mirrorMeta)).catch(() => null)
    ]);

    if (!isObject(raw) || !settings.hasData(raw)) {
      throw new Error(settings.error || "The offset mirror did not contain any offsets.");
    }

    return normalizeOffsets(raw, {
      name: settings.name,
      build: (mirrorMeta && mirrorMeta.build) || "",
      updatedAt: (mirrorMeta && mirrorMeta.updatedAt) || "",
      engine: settings.engine
    });
  }

  async function loadRobrunOffsets(meta) {
    return loadMirrorOffsets(meta, {
      mirror: ROBRUN_MIRROR,
      mirrorMeta: ROBRUN_MIRROR_META,
      name: "Rob Run",
      engine: "Unity",
      hasData: (raw) => isObject(raw.Classes),
      error: "The Rob Run mirror did not contain any offsets."
    });
  }

  async function loadDayzOffsets(meta) {
    return loadMirrorOffsets(meta, {
      mirror: DAYZ_MIRROR,
      mirrorMeta: DAYZ_MIRROR_META,
      name: "DayZ",
      engine: "Enfusion",
      hasData: (raw) =>
        isObject(raw.Symbols) || isObject(raw.Structs) || isObject(raw.Events),
      error: "The DayZ mirror did not contain any offsets."
    });
  }

  async function loadFortniteOffsets(meta) {
    return loadMirrorOffsets(meta, {
      mirror: FORTNITE_MIRROR,
      mirrorMeta: FORTNITE_MIRROR_META,
      name: "Fortnite",
      engine: "Unreal Engine 5",
      hasData: (raw) => isObject(raw.Core) && isObject(raw.Player),
      error: "The Fortnite mirror did not contain any offsets."
    });
  }

  async function loadKittyOffsets(slug, endpoint, meta) {
    const key = String(slug || "").trim().toLowerCase();
    const mirrorPath = meta && meta.kittyMirror ? meta.kittyMirror : `${KITTY_DUMP_MIRROR}${key}.json`;

    try {
      const raw = await fetchJSON(siteUrl(mirrorPath));
      return normalizeOffsets(raw, meta);
    } catch (error) {
      if (error.status !== 404) {
        console.warn("Ketamine.cc: KittyHook mirror miss, trying the live dump.", error);
      }
    }

    const path = endpoint || `/games/${encodeURIComponent(key)}/offsets.json`;
    const raw = await fetchJSON(resolvePath(path));
    return normalizeOffsets(raw, meta);
  }

  async function loadOffsets(slug, endpoint, meta) {
    if (meta && meta.source === "dumpspace") return loadDumpspaceOffsets(meta);
    if (meta && meta.source === "imtheo") return loadImtheoOffsets(meta);
    if (meta && meta.source === "valkz") return loadValkzOffsets(meta);
    if (meta && meta.source === "robrun") return loadRobrunOffsets(meta);
    if (meta && meta.source === "dayz") return loadDayzOffsets(meta);
    if (meta && meta.source === "fortnite") return loadFortniteOffsets(meta);
    return loadKittyOffsets(slug, endpoint, meta);
  }

  window.KETAMINE_API = {
    loadCatalog,
    loadOffsets,
    loadRobloxVersion,
    loadSteamBuild,
    normalizeOffsets
  };
})();
