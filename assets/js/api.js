/*
 * Ketamine.cc
 * KittyHook API client and offset normalizer.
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

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function resolvePath(path) {
    if (/^https?:\/\//i.test(path)) return path;
    return new URL(String(path).replace(/^\/+/, ""), API_BASE).href;
  }

  async function fetchJSON(url) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30000);

    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`${url} returned HTTP ${response.status}`);
      }

      return await response.json();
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
        if (isRoot && normalizedKey === "classes" && hasOffsets) continue;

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
      fields.push({
        name,
        value,
        search: `${title} ${name} ${value}`.toLowerCase()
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
    const leaves = [];
    collectLeaves(raw, [], leaves, true);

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
      updatedAt:
        readMeta(raw, "UpdatedAt") ||
        readMeta(raw, "Updated_At") ||
        extra.updatedAt ||
        "",
      name: readMeta(raw, "Game") || extra.name || ""
    };
  }

  async function loadCatalog() {
    const payload = await fetchJSON(resolvePath("/api/games"));
    const games = Array.isArray(payload && payload.games) ? payload.games : [];

    return games.map((game) => ({
      slug: String(game.slug || "").toLowerCase(),
      name: String(game.name || ""),
      build: String(game.build || ""),
      updatedAt: String(game.updated_at || ""),
      offsetCount: Number(game.offset_count) || 0,
      endpoint:
        game && game.endpoints && typeof game.endpoints.json === "string"
          ? game.endpoints.json
          : `/games/${encodeURIComponent(game.slug || "")}/offsets.json`
    }));
  }

  async function loadOffsets(slug, endpoint, meta) {
    const path = endpoint || `/games/${encodeURIComponent(slug)}/offsets.json`;
    const raw = await fetchJSON(resolvePath(path));
    return normalizeOffsets(raw, meta);
  }

  window.KETAMINE_API = {
    loadCatalog,
    loadOffsets,
    normalizeOffsets
  };
})();
