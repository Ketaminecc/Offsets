/*
 * Ketamine.cc
 * Page rendering, search, and clipboard behaviour.
 */

(function () {
  "use strict";

  const config = window.KETAMINE_CONFIG;
  const api = window.KETAMINE_API;

  if (!config || !Array.isArray(config.games) || !api) {
    console.error("Ketamine.cc: config.js or api.js failed to load.");
    return;
  }

  const GAMES = config.games;
  const LATEST_DAYS = Number(config.latestDays) || 14;
  const CHUNK_SIZE = 250;
  const MAX_SEARCH_ROWS = 300;
  const ICON_VERSION = "2";

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  const SVG = {
    search: `
      <circle cx="11" cy="11" r="6.5"></circle>
      <path d="m16 16 4 4"></path>`,
    copy: `
      <rect x="9" y="9" width="10" height="10" rx="2"></rect>
      <path d="M15 9V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"></path>`,
    check: `<path d="m5 12.5 4.2 4.2L19 7"></path>`,
    download: `
      <path d="M12 3v12"></path>
      <path d="m7 10 5 5 5-5"></path>
      <path d="M5 21h14"></path>`
  };

  function icon(name, className) {
    return `<svg class="icon${className ? ` ${className}` : ""}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${SVG[name]}</svg>`;
  }

  function escapeHTML(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const escapeAttr = escapeHTML;

  function normalize(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseDate(value) {
    if (!value) return null;

    const text = String(value).trim();
    if (!text) return null;

    // The API emits timestamps with microseconds; trim to milliseconds.
    const cleaned = text.replace(/(\.\d{3})\d+/, "$1").replace(" ", "T");
    const date = new Date(cleaned.length === 10 ? `${cleaned}T12:00:00Z` : cleaned);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const fullDateTime = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
    timeZoneName: "short"
  });

  const shortDate = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC"
  });

  const numberFormat = new Intl.NumberFormat("en-US");

  function formatCount(value) {
    return numberFormat.format(Number(value) || 0);
  }

  function isLatest(date) {
    if (!date) return false;
    const age = Date.now() - date.getTime();
    return age <= LATEST_DAYS * 86400000 && age >= -86400000;
  }

  function relativeAge(date) {
    if (!date) return "";
    const diff = Date.now() - date.getTime();
    if (!Number.isFinite(diff) || diff < 0) return "";

    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;

    return `${Math.floor(hours / 24)}d ago`;
  }

  function gameStatus(updatedAt) {
    const date = parseDate(updatedAt);
    if (!date) return { text: "", latest: false };
    if (isLatest(date)) return { text: "LATEST", latest: true };
    return { text: shortDate.format(date).toUpperCase(), latest: false };
  }

  function cleanBuild(build) {
    const value = String(build || "").trim();
    if (!value || /^unknown$/i.test(value)) return "";
    return value.replace(/^build\s+/i, "");
  }

  function hashString(value) {
    let hash = 2166136261;
    const text = String(value || "");

    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }

    return hash >>> 0;
  }

  function hslToHex(hue, saturation, lightness) {
    const s = saturation / 100;
    const l = lightness / 100;
    const chroma = s * Math.min(l, 1 - l);
    const channel = (offset) => {
      const k = (offset + hue / 30) % 12;
      const value = l - chroma * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
      return Math.round(255 * value).toString(16).padStart(2, "0");
    };

    return `#${channel(0)}${channel(8)}${channel(4)}`;
  }

  function brandColors(game) {
    const configured = Array.isArray(game && game.colors)
      ? game.colors.filter((color) => typeof color === "string" && color.trim())
      : [];

    if (configured.length >= 2) return [configured[0], configured[1]];
    if (configured.length === 1) return [configured[0], configured[0]];

    const hue = hashString(`${(game && game.name) || ""} ${(game && game.slug) || ""}`) % 360;
    return [hslToHex(hue, 66, 58), hslToHex((hue + 42) % 360, 70, 42)];
  }

  function hexToRgbTriplet(hex) {
    const value = String(hex || "").trim().replace(/^#/, "");
    const full = value.length === 3 ? value.split("").map((char) => char + char).join("") : value;
    if (!/^[0-9a-f]{6}$/i.test(full)) return "221, 51, 69";

    return [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16)).join(", ");
  }

  function brandStyle(game) {
    const [first, second] = brandColors(game);
    return `--brand-a:${first};--brand-b:${second};--brand-a-rgb:${hexToRgbTriplet(first)};--brand-b-rgb:${hexToRgbTriplet(second)};`;
  }

  function fallbackIcon(name) {
    const words = String(name || "?")
      .replace(/[^A-Za-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
    const letters = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2)).toUpperCase();
    const size = letters.length > 1 ? 54 : 76;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="55" text-anchor="middle" dominant-baseline="middle" font-family="Arial Black, Impact, sans-serif" font-size="${size}" font-weight="900" fill="#fff">${letters}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  function iconUrl(game) {
    let icon = game.icon || fallbackIcon(game.name || game.slug);
    if (!/^data:/i.test(icon)) {
      icon += `${icon.includes("?") ? "&" : "?"}v=${ICON_VERSION}`;
    }
    try {
      return new URL(icon, document.baseURI).href;
    } catch (error) {
      return icon;
    }
  }

  function gameUrl(game) {
    return `game.html?game=${encodeURIComponent(game.slug)}`;
  }

  function gameBySlug(slug) {
    const wanted = String(slug || "").toLowerCase();
    return GAMES.find((game) => String(game.slug).toLowerCase() === wanted) || null;
  }

  /* ------------------------------------------------------------------------
     Clipboard and toast
     ---------------------------------------------------------------------- */

  let toastTimer = 0;
  const copyTimers = new WeakMap();

  function ensureToast() {
    let toast = $("#toast");
    if (toast) return toast;

    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.innerHTML = `${icon("check")}<span data-toast-text></span>`;
    document.body.appendChild(toast);
    return toast;
  }

  function showToast(message) {
    const toast = ensureToast();
    const label = $("[data-toast-text]", toast);
    label.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 1900);
  }

  function legacyCopy(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    area.style.pointerEvents = "none";
    document.body.appendChild(area);
    area.select();

    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }

    area.remove();
    return copied;
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (error) {
        // Fall through to the textarea method.
      }
    }
    return legacyCopy(text);
  }

  function markCopied(button) {
    button.classList.add("is-copied");
    window.clearTimeout(copyTimers.get(button));
    const timer = window.setTimeout(() => {
      button.classList.remove("is-copied");
    }, 1500);
    copyTimers.set(button, timer);
  }

  function initCopyButtons() {
    document.addEventListener("click", async (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest("[data-copy]");
      if (!button) return;

      if (button.closest("summary")) {
        event.preventDefault();
        event.stopPropagation();
      }

      const value = button.getAttribute("data-copy");
      if (!value) return;

      const copied = await copyText(value);
      if (!copied) {
        showToast("Copy failed - select the value manually");
        return;
      }

      markCopied(button);
      showToast("Copied full address");
    });
  }

  /* ------------------------------------------------------------------------
     Downloads
     ---------------------------------------------------------------------- */

  function fileBaseName(game) {
    const text = String(game.name || game.slug || "offsets")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase();

    return `${text || "game"}-offsets`;
  }

  function cppString(value) {
    return `"${String(value)
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n")
      .replace(/\t/g, "\\t")}"`;
  }

  function cppNamespace(game) {
    const text = String(game.name || game.slug || "game")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toLowerCase();

    return `${/^[0-9]/.test(text) ? "game_" : ""}${text || "game"}_offsets`;
  }

  function cppIdentifier(section, field, used) {
    const raw = `${section === "General" ? "" : `${section}_`}${field}`
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "");
    let base = `k_${raw || "value"}`;
    if (base.length > 110) base = base.slice(0, 110);

    let identifier = base;
    let suffix = 2;

    while (used.has(identifier)) {
      identifier = `${base}_${suffix}`;
      suffix += 1;
    }

    used.add(identifier);
    return identifier;
  }

  function isNumericValue(value) {
    return /^(?:0x[0-9a-f]+|\d+)$/i.test(String(value));
  }

  function downloadBanner(game, meta, prefix) {
    const lines = [
      `${prefix} ${game.name} offsets`,
      `${prefix} Build: ${meta.build || "unknown"}`,
      `${prefix} Updated: ${meta.updatedAt || "unknown"}`,
      `${prefix} Engine: ${meta.engine || "unknown"}`,
      `${prefix} Source: ${meta.source}`
    ];

    if (meta.upstream) {
      lines.push(`${prefix} Upstream: ${meta.upstream}`);
    }

    lines.push(
      `${prefix} Offsets: ${formatCount(meta.count)}`,
      `${prefix} Generated by Ketamine.cc`
    );

    return lines;
  }

  function cppDownload(game, result, meta, isSource) {
    const namespace = cppNamespace(game);
    const used = new Set();
    const lines = downloadBanner(game, meta, "//");

    lines.push(isSource ? "" : "#pragma once");
    lines.push("#include <array>", "#include <cstdint>", "#include <string_view>", "");
    lines.push(`namespace ${namespace} {`, "");

    for (const section of result.sections) {
      lines.push(`// ${section.title}`);

      for (const field of section.fields) {
        const identifier = cppIdentifier(section.title, field.name, used);

        if (isNumericValue(field.value)) {
          lines.push(`inline constexpr std::uintptr_t ${identifier} = ${field.value};`);
        } else if (field.value === "true" || field.value === "false") {
          lines.push(`inline constexpr bool ${identifier} = ${field.value};`);
        } else {
          lines.push(`inline constexpr std::string_view ${identifier} = ${cppString(field.value)};`);
        }
      }

      lines.push("");
    }

    lines.push(
      "struct Entry {",
      "  std::string_view group;",
      "  std::string_view name;",
      "  std::string_view value;",
      "};",
      "",
      `inline constexpr std::array<Entry, ${meta.count}> kEntries = {{`
    );

    for (const section of result.sections) {
      for (const field of section.fields) {
        lines.push(
          `  {${cppString(section.title)}, ${cppString(field.name)}, ${cppString(field.value)}},`
        );
      }
    }

    lines.push("}};", "");

    if (isSource) {
      lines.push(
        "inline const Entry* find(std::string_view group, std::string_view name) {",
        "  for (const auto& entry : kEntries) {",
        "    if (entry.group == group && entry.name == name) return &entry;",
        "  }",
        "",
        "  return nullptr;",
        "}"
      );
    }

    lines.push("", `} // namespace ${namespace}`, "");
    return lines.join("\n");
  }

  function jsonDownload(game, result, meta) {
    return JSON.stringify(
      {
        game: game.name,
        slug: game.slug,
        source: meta.source,
        build: meta.build || null,
        updatedAt: meta.updatedAt || null,
        engine: meta.engine || null,
        count: meta.count,
        sections: result.sections.map((section) => ({
          name: section.title,
          offsets: section.fields.map((field) => ({ name: field.name, value: field.value }))
        }))
      },
      null,
      2
    );
  }

  function textDownload(game, result, meta) {
    const lines = downloadBanner(game, meta, "#");
    lines.push("");

    for (const section of result.sections) {
      lines.push(`[${section.title}]`);
      for (const field of section.fields) {
        lines.push(`${field.name} = ${field.value}`);
      }
      lines.push("");
    }

    return lines.join("\n");
  }

  function csvCell(value) {
    return `"${String(value).replace(/"/g, '""')}"`;
  }

  function csvDownload(result) {
    const lines = ["section,name,value"];

    for (const section of result.sections) {
      for (const field of section.fields) {
        lines.push(`${csvCell(section.title)},${csvCell(field.name)},${csvCell(field.value)}`);
      }
    }

    return lines.join("\r\n");
  }

  function buildDownload(format, game, result, meta) {
    const base = fileBaseName(game);

    switch (format) {
      case "h":
        return {
          name: `${base}.h`,
          mime: "text/x-c++hdr",
          content: cppDownload(game, result, meta, false)
        };
      case "cpp":
        return {
          name: `${base}.cpp`,
          mime: "text/x-c++src",
          content: cppDownload(game, result, meta, true)
        };
      case "json":
        return {
          name: `${base}.json`,
          mime: "application/json",
          content: jsonDownload(game, result, meta)
        };
      case "txt":
        return {
          name: `${base}.txt`,
          mime: "text/plain",
          content: textDownload(game, result, meta)
        };
      case "csv":
        return {
          name: `${base}.csv`,
          mime: "text/csv",
          content: csvDownload(result)
        };
      default:
        return null;
    }
  }

  function saveDownload(file) {
    const blob = new Blob([file.content], { type: `${file.mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = file.name;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function downloadMenuMarkup() {
    return `
      <details class="download-menu" data-download-menu>
        <summary class="download-button">
          ${icon("download")}
          <span>Download</span>
        </summary>
        <div class="download-options">
          <button type="button" data-download="h"><code>.h</code><span>C++ header</span></button>
          <button type="button" data-download="cpp"><code>.cpp</code><span>C++ source</span></button>
          <button type="button" data-download="json"><code>.json</code><span>JSON data</span></button>
          <button type="button" data-download="txt"><code>.txt</code><span>Plain text</span></button>
          <button type="button" data-download="csv"><code>.csv</code><span>Spreadsheet</span></button>
        </div>
      </details>`;
  }

  /* ------------------------------------------------------------------------
     Home
     ---------------------------------------------------------------------- */

  function gameCardMarkup(game) {
    return `
      <a class="game-card" href="${gameUrl(game)}" data-game-card="${escapeAttr(game.slug)}" data-search="${escapeAttr(normalize(`${game.name} ${game.slug}`))}" style="${escapeAttr(brandStyle(game))}">
        <span class="game-card-top">
          <span class="game-card-title">${escapeHTML(game.name)}<span class="sr-only"> offsets</span></span>
          <span class="game-card-status" data-card-status hidden></span>
        </span>
        <span class="game-card-icon${game.iconWide ? " is-wide" : ""}" style="--game-icon:url('${escapeAttr(iconUrl(game))}')" aria-hidden="true"></span>
      </a>`;
  }

  function updateCardStatus(card, meta) {
    const node = $("[data-card-status]", card);
    if (!node) return;

    if (!meta) {
      node.hidden = true;
      return;
    }

    const status = gameStatus(meta.updatedAt || meta.updated_at);
    if (!status.text) {
      node.hidden = true;
      return;
    }

    node.hidden = false;
    node.className = `game-card-status ${status.latest ? "is-latest" : "is-stale"}`;
    node.innerHTML = `<span class="status-dot" aria-hidden="true"></span><span>${escapeHTML(status.text)}</span>`;
  }

  function initHome() {
    const grid = $("[data-game-grid]");
    if (!grid) return;

    const input = $("#game-search");
    const empty = $("[data-grid-empty]");
    const cards = new Map();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    let query = input ? input.value : "";
    let tiltCard = null;

    function applyFilter() {
      const needle = normalize(query);
      let visible = 0;

      cards.forEach((card) => {
        const haystack = card.getAttribute("data-search") || "";
        const matches = !needle || haystack.includes(needle);
        card.hidden = !matches;
        if (matches) visible += 1;
      });

      if (tiltCard && tiltCard.hidden) {
        resetTilt(tiltCard);
        tiltCard = null;
      }

      if (empty) empty.hidden = visible > 0 || !needle;
    }

    function registerCards() {
      $$("[data-game-card]", grid).forEach((card) => {
        cards.set(card.getAttribute("data-game-card"), card);
      });
    }

    function resetTilt(card) {
      if (!card) return;
      card.classList.remove("is-tilting");
      card.style.removeProperty("--rx");
      card.style.removeProperty("--ry");
      card.style.removeProperty("--mx");
      card.style.removeProperty("--my");
    }

    function handleTiltMove(event) {
      if (!finePointer.matches || reducedMotion.matches || event.pointerType === "touch") return;

      const card = event.target instanceof Element ? event.target.closest(".game-card") : null;
      if (!card || card.hidden) {
        resetTilt(tiltCard);
        tiltCard = null;
        return;
      }

      if (card !== tiltCard) {
        resetTilt(tiltCard);
        tiltCard = card;
        card.classList.add("is-tilting");
      }

      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      const rotateX = (0.5 - y) * 9;
      const rotateY = (x - 0.5) * 11;

      card.style.setProperty("--rx", `${rotateX.toFixed(2)}deg`);
      card.style.setProperty("--ry", `${rotateY.toFixed(2)}deg`);
      card.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
      card.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    }

    grid.innerHTML = GAMES.map(gameCardMarkup).join("");
    registerCards();
    applyFilter();

    grid.addEventListener("pointermove", handleTiltMove);
    grid.addEventListener("pointerleave", () => {
      resetTilt(tiltCard);
      tiltCard = null;
    });

    if (input) {
      input.addEventListener("input", () => {
        query = input.value;
        applyFilter();
      });

      input.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !input.value) return;
        event.preventDefault();
        input.value = "";
        query = "";
        applyFilter();
      });

      document.addEventListener("keydown", (event) => {
        if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
        const target = event.target;
        const typing =
          target instanceof HTMLElement &&
          (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
        if (typing) return;
        event.preventDefault();
        input.focus();
      });
    }

    api.loadCatalog()
      .then((catalog) => {
        const bySlug = new Map(catalog.map((game) => [game.slug, game]));
        // KittyHook lists a few games that only exist as placeholders. Skip
        // entries with no publish time and no offsets so empty cards such as
        // Rainbow Six Siege never reach the grid.
        const extras = catalog.filter(
          (game) =>
            game.slug &&
            !cards.has(game.slug) &&
            (Boolean(game.updatedAt) || Number(game.offsetCount) > 0)
        );

        if (extras.length) {
          grid.insertAdjacentHTML(
            "beforeend",
            extras
              .map((game) => {
                const name = game.name || game.slug;
                return gameCardMarkup({
                  slug: game.slug,
                  name,
                  icon: game.icon || fallbackIcon(name),
                  iconWide: !!game.iconWide,
                  colors: game.colors
                });
              })
              .join("")
          );
          registerCards();
        }

        cards.forEach((card, slug) => updateCardStatus(card, bySlug.get(slug)));
        applyFilter();
      })
      .catch((error) => {
        console.error("Ketamine.cc: could not load the catalog.", error);
        const note = $("[data-grid-note]");
        if (note) note.hidden = false;
      });
  }

  /* ------------------------------------------------------------------------
     Game page
     ---------------------------------------------------------------------- */

  function showLoading(root, game, mode) {
    const label = mode && mode.id !== "external" ? ` ${mode.label.toLowerCase()}` : "";
    root.innerHTML = `
      <div class="state">
        <p class="state-kicker">${escapeHTML(game.name)}</p>
        <h1>Loading${escapeHTML(label)} offsets</h1>
        <p>Fetching the latest dump from the live source.</p>
        <span class="loading-bar" aria-hidden="true"></span>
      </div>`;
  }

  function showError(root, game, mode) {
    const internal = mode && mode.id === "internal";
    const modeLabel = internal ? " internal" : "";
    document.title = `${game.name}${modeLabel} offsets - Ketamine.cc`;
    root.innerHTML = `
      <div class="state">
        <p class="state-kicker">${escapeHTML(game.name)}</p>
        <h1>Couldn't load${escapeHTML(modeLabel)} offsets</h1>
        <p>${internal
          ? "The internal dump is not available for this build yet. The external offsets are still available."
          : "The live offset source did not respond. Check your connection and try again."}</p>
        <div class="state-actions">
          <button class="button button-primary" type="button" data-retry>Try again</button>
          ${internal ? `<a class="button" href="game.html?game=${encodeURIComponent(game.slug)}">View external offsets</a>` : ""}
          <a class="button" href="index.html">Back to games</a>
        </div>
      </div>`;

    const retry = $("[data-retry]", root);
    if (retry) retry.addEventListener("click", () => window.location.reload());
  }

  function showMissingGame(root, slug) {
    document.title = "Game not found - Ketamine.cc";
    root.innerHTML = `
      <div class="state">
        <p class="state-kicker">404</p>
        <h1>Game not found</h1>
        <p>${slug ? `"${escapeHTML(slug)}" is not in the catalog.` : "No game was selected."}</p>
        <div class="state-actions">
          <a class="button button-primary" href="index.html">Back to games</a>
        </div>
      </div>`;
  }

  const IMPORTANT_FIELD_RULES = [
    [/^(?:dw)?entity_?list$|^gentity_?list$/i, 100],
    [/^(?:dw)?local_?player(?:controller|pawn)?$/i, 100],
    [/^(?:dw)?view_?matrix$/i, 98],
    [/^(?:dw)?global_?vars$/i, 96],
    [/^(?:dw)?game_?rules$/i, 94],
    [/^(?:dw)?game_?entity_?system$/i, 92],
    [/^(?:dw)?view_?angles$/i, 90],
    [/^(?:main_?camera|camera_?static)$/i, 90],
    [/^(?:dw)?view_?render$/i, 86],
    [/^(?:dw)?planted_?c4$/i, 84],
    [/^(?:dw)?citadel_?input$|^player_?input$/i, 82],
    [/^il2cpp_?(?:resolve_?icall|class_?from_?name|domain_?get)$/i, 80],
    [/(?:^|\.)(?:m_?i_?health|health)$/i, 78],
    [/(?:^|\.)(?:m_?i_?life_?state|life_?state)$/i, 74],
    [/(?:^|\.)(?:m_?i_?team_?num|team|current_?team)$/i, 72],
    [/(?:^|\.)(?:m_?vec_?origin|vec_?origin|position)$/i, 68],
    [/(?:^|\.)(?:m_?b_?spotted|spotted|dormant|visible)$/i, 66],
    [/(?:^|\.)(?:m_?h_?active_?weapon|active_?weapon|weapon)$/i, 64],
    [/(?:^|\.)(?:bone_?matrix|bone_?array)$/i, 64],
    [/(?:^|\.)(?:m_?vec_?velocity|velocity|speed)$/i, 58],
    [/(?:^|\.)(?:m_?fl_?field_?of_?view|field_?of_?view|fov)$/i, 56],
    [/(?:^|\.)(?:dw)?(?:m_?fl_?sensitivity|sensitivity)$/i, 56],
    [/(?:^|\.)(?:recoil)$/i, 54],
    [/(?:^|\.)(?:display_?name|username|player_?name)$/i, 46],
    [/(?:^|\.)(?:player_?flags|playerflags)$/i, 46],
    [/(?:^|\.)(?:movement|player_?model)$/i, 40]
  ];

  const IMPORTANT_SECTION_RULES = [
    [/^client_dll$/i, 24],
    [/^GameAssembly$/i, 22],
    [/^BasePlayer$/i, 22],
    [/^local_player_static$/i, 24],
    [/^entitylist$/i, 24],
    [/^camera$/i, 20],
    [/^PlayerInput$/i, 18],
    [/^movement$/i, 18],
    [/^game_manager$/i, 14],
    [/^BaseEntity$/i, 12],
    [/^buttons$/i, 10],
    [/^interfaces$/i, 10]
  ];

  function fieldImportance(field) {
    const name = String(field.name || "").toLowerCase();
    const section = String(field.section || "");
    let score = 0;

    for (const [pattern, weight] of IMPORTANT_FIELD_RULES) {
      if (pattern.test(name)) score = Math.max(score, weight);
    }

    for (const [pattern, weight] of IMPORTANT_SECTION_RULES) {
      if (pattern.test(section)) {
        score += weight;
        break;
      }
    }

    return score;
  }

  function prepareSections(sections) {
    for (const section of sections) {
      if (/^schemas\./i.test(section.title)) continue;
      for (const field of section.fields) {
        field.importance = fieldImportance(field);
      }
      section.fields.sort((first, second) => second.importance - first.importance);
    }
    return sections;
  }

  function selectKeyOffsets(sections, game) {
    const configured = game && Array.isArray(game.keyOffsets) ? game.keyOffsets : [];

    if (configured.length) {
      const byPath = new Map();

      for (const section of sections) {
        for (const field of section.fields) {
          byPath.set(field.path, field);
          byPath.set(`${section.title}.${field.name}`, field);
        }
      }

      const selected = [];
      const seen = new Set();

      for (const key of configured) {
        const field = byPath.get(key);
        if (!field || seen.has(field.path)) continue;
        seen.add(field.path);
        selected.push(field);
      }

      if (selected.length >= 4) return selected;
    }

    const candidates = [];

    for (const section of sections) {
      if (/^schemas\./i.test(section.title)) continue;
      for (const field of section.fields) {
        if (field.importance >= 60) candidates.push(field);
      }
    }

    candidates.sort(
      (first, second) =>
        second.importance - first.importance || first.name.localeCompare(second.name)
    );

    const selected = [];
    const seen = new Set();

    for (const field of candidates) {
      const key = String(field.name || "").toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      selected.push(field);
      if (selected.length === 12) break;
    }

    return selected;
  }

  function sectionMeta(section) {
    const title = String(section || "");

    if (/^schemas\./i.test(title)) {
      return { kind: "Schema field", module: title.slice(8) };
    }
    if (/^GameAssembly$/i.test(title)) {
      return { kind: "Function offset", module: "GameAssembly.dll" };
    }
    if (/(?:^|[._-])dll$/i.test(title)) {
      return { kind: "Module offset", module: title };
    }
    if (/^interfaces$/i.test(title)) {
      return { kind: "Interface offset", module: "" };
    }
    if (/^buttons$/i.test(title)) {
      return { kind: "Input offset", module: "" };
    }
    if (/^general$/i.test(title)) {
      return { kind: "Offset", module: "" };
    }

    return { kind: "Class offset", module: "" };
  }

  function fieldCopyText(field) {
    const path = field.path || [field.section, field.name].filter(Boolean).join(".");
    return `${path} = ${field.value}`;
  }

  function offsetDetailMarkup(field) {
    const section = field.section || "General";
    const meta = sectionMeta(section);
    const schema = /^schemas\./i.test(section) && field.name.includes(".");
    const copyText = fieldCopyText(field);
    let className = "";
    let memberName = "";

    if (schema) {
      const split = field.name.lastIndexOf(".");
      className = field.name.slice(0, split);
      memberName = field.name.slice(split + 1);
    }

    const items = [["Namespace", field.namespace || section]];
    if (meta.module) items.push(["Module", meta.module]);
    items.push(["Kind", meta.kind]);
    if (className) items.push(["Class", className]);
    if (memberName) items.push(["Member", memberName]);
    items.push(["Path", field.path || [section, field.name].filter(Boolean).join(".")]);

    const metaItems = items
      .map(
        ([label, value]) =>
          `<div><dt>${escapeHTML(label)}</dt><dd><code>${escapeHTML(value)}</code></dd></div>`
      )
      .join("");
    const decimal =
      field.decimal === null || field.decimal === undefined
        ? ""
        : `<span class="offset-decimal">(${escapeHTML(formatCount(field.decimal))})</span>`;

    return `
      <div class="offset-detail">
        <dl class="offset-meta">
          ${metaItems}
          <div><dt>Value</dt><dd><code>${escapeHTML(field.value)}</code>${decimal}</dd></div>
        </dl>
        <button class="detail-copy" type="button" data-copy="${escapeAttr(copyText)}" title="Copy full address">
          ${icon("copy")}
          <span>Copy address</span>
        </button>
      </div>`;
  }

  function fieldMarkup(field) {
    const copyText = fieldCopyText(field);

    return `
      <details class="offset-row">
        <summary class="offset-summary" title="Show offset details">
          <code class="offset-name">${escapeHTML(field.name)}</code>
          <button class="offset-value" type="button" data-copy="${escapeAttr(copyText)}" aria-label="Copy full address ${escapeAttr(copyText)}" title="Copy full address">
            <code>${escapeHTML(field.value)}</code>
            ${icon("copy", "copy-icon")}
            ${icon("check", "check-icon")}
          </button>
          <span class="offset-chevron" aria-hidden="true"></span>
        </summary>
        ${offsetDetailMarkup(field)}
      </details>`;
  }

  function groupMarkup(section, index, open) {
    return `
      <details class="offset-group" id="${escapeAttr(section.id)}" data-group-index="${index}"${open ? " open" : ""}>
        <summary>
          <code class="group-name">${escapeHTML(section.title)}</code>
          <span class="group-count">${escapeHTML(formatCount(section.fields.length))}</span>
          <span class="group-chevron" aria-hidden="true"></span>
        </summary>
        <div class="group-body" data-group-body></div>
      </details>`;
  }

  function mountGroup(body, section) {
    if (body.dataset.mounted === "1") return;
    body.dataset.mounted = "1";
    body.innerHTML = `
      <div class="offset-rows" data-rows></div>
      <button class="more-button" type="button" data-more hidden></button>`;

    const more = $("[data-more]", body);
    if (more) {
      more.addEventListener("click", () => appendRows(body, section));
    }

    appendRows(body, section);
  }

  function appendRows(body, section) {
    const rows = $("[data-rows]", body);
    const more = $("[data-more]", body);
    if (!rows) return;

    const rendered = Number(body.dataset.rendered || 0);
    const next = Math.min(section.fields.length, rendered + CHUNK_SIZE);
    rows.insertAdjacentHTML(
      "beforeend",
      section.fields.slice(rendered, next).map(fieldMarkup).join("")
    );
    body.dataset.rendered = String(next);

    if (!more) return;
    const remaining = section.fields.length - next;
    more.hidden = remaining <= 0;
    if (remaining > 0) {
      more.textContent = `Show ${formatCount(remaining)} more`;
    }
  }

  function renderMeta(build, updated, total, engine) {
    const parts = [];

    if (build) {
      parts.push(
        `<span class="meta-item"><span class="meta-label">Build</span> <code>${escapeHTML(build)}</code></span>`
      );
    }

    if (engine) {
      parts.push(
        `<span class="meta-item"><span class="meta-label">Engine</span> <span>${escapeHTML(engine)}</span></span>`
      );
    }

    if (updated) {
      const age = relativeAge(updated);
      parts.push(
        `<span class="meta-item"><span class="meta-label">Updated</span> <span>${escapeHTML(fullDateTime.format(updated))}</span>${age ? ` <span class="meta-age">${escapeHTML(age)}</span>` : ""}</span>`
      );
    }

    parts.push(
      `<span class="meta-item"><span class="meta-label">Offsets</span> <span>${escapeHTML(formatCount(total))}</span></span>`
    );

    return parts.join("");
  }

  function renderStaleBuild(root, game, build) {
    if (!game.staleNote || !game.staleBuildPrefix) return;
    if (!String(build || "").startsWith(game.staleBuildPrefix)) return;

    const note = $("[data-build-note]", root);
    if (!note) return;
    note.textContent = game.staleNote;
    note.hidden = false;
  }

  function renderLiveBuild(root, game, build, dumpUpdated) {
    if (game.liveBuildCheck === false) return;

    let check = null;
    let label = "build";

    if (game.steamAppId) {
      check = api.loadSteamBuild(game.steamAppId);
    } else if (game.liveVersion === "roblox") {
      check = api.loadRobloxVersion();
      label = "version";
    }

    if (!check || !build) return;

    const dumpTime = dumpUpdated instanceof Date ? dumpUpdated.getTime() : 0;

    check
      .then((live) => {
        if (!live || !live.buildId || live.buildId === build) return;

        // Some sources keep their own build label and only bump the publish
        // time. If the dump was published after the live build, trust it.
        const liveTime = parseDate(live.updatedAt);
        if (dumpTime && liveTime && dumpTime > liveTime.getTime()) return;

        const note = $("[data-build-note]", root);
        if (note) {
          note.innerHTML = `The game is on ${label} <code>${escapeHTML(live.buildId)}</code>; this dump is labeled <code>${escapeHTML(build)}</code>. The source has not republished it with the new ${label} yet.`;
          note.hidden = false;
        }

        const status = $(".status-pill", root);
        if (status) {
          status.classList.remove("is-latest");
          status.classList.add("is-build");
          status.innerHTML = `<span class="status-dot" aria-hidden="true"></span>NEW BUILD LIVE`;
        }
      })
      .catch((error) => {
        console.warn("Ketamine.cc: could not check the live game build.", error);
      });
  }

  function renderGame(root, game, result, catalogEntry, options) {
    const activeMode = options && options.activeMode;
    const modes = options && options.modes;
    const internal = activeMode && activeMode.id === "internal";
    const modeLabel = internal ? ` ${activeMode.label}` : "";
    const build = cleanBuild(result.build || (!internal && catalogEntry && catalogEntry.build) || "");
    const engine = result.engine || (!internal && catalogEntry && catalogEntry.engine) || game.engine || "";
    const updatedAt = result.updatedAt || (!internal && catalogEntry && catalogEntry.updatedAt) || "";
    const updated = parseDate(updatedAt);
    const status = gameStatus(updatedAt);
    const latest = status.latest && status.text === "LATEST";
    const statusText = latest
      ? "LATEST"
      : updated
        ? `UPDATED ${shortDate.format(updated).toUpperCase()}`
        : "";
    const total = result.total;
    const sections = prepareSections(result.sections);

    // The mascot chat reads this instead of re-fetching the dump.
    window.KETAMINE_PAGE_DATA = {
      game: {
        slug: game.slug,
        name: game.name,
        icon: game.icon,
        iconWide: !!game.iconWide,
        colors: game.colors,
        modes: game.modes
      },
      result: {
        sections,
        total: result.total,
        build: result.build,
        engine: result.engine,
        updatedAt: result.updatedAt
      },
      build,
      engine,
      updatedAt,
      total,
      mode: activeMode || null
    };

    const keySource = activeMode ? { ...game, ...activeMode } : game;
    const keyFields = selectKeyOffsets(sections, keySource).map((field) => {
      if (!field.section || !field.section.startsWith("Classes.")) return field;
      return { ...field, name: `${field.section.slice("Classes.".length)}.${field.name}` };
    });
    const displaySections =
      keyFields.length >= 4
        ? [{ id: "key-offsets", key: "key-offsets", title: "Key offsets", fields: keyFields }, ...sections]
        : sections;

    document.title = `${game.name}${modeLabel} offsets - Ketamine.cc`;

    const description = $('meta[name="description"]');
    if (description) {
      description.setAttribute(
        "content",
        `${game.name}${internal ? " internal" : ""} offsets${build ? ` for build ${build}` : ""}${updated ? `, updated ${fullDateTime.format(updated)}` : ""}.`
      );
    }

    const sourceTabs =
      modes && modes.length > 1
        ? `<nav class="source-tabs" aria-label="Offset type">
            ${modes
              .map((mode) => {
                const selected = activeMode && mode.id === activeMode.id;
                const href = `game.html?game=${encodeURIComponent(game.slug)}&mode=${encodeURIComponent(mode.id)}`;
                return `<a class="source-tab${selected ? " is-active" : ""}" href="${href}"${selected ? ' aria-current="page"' : ""}>
                  <span>${escapeHTML(mode.label)}</span>
                </a>`;
              })
              .join("")}
          </nav>`
        : "";

    root.innerHTML = `
      <section class="game-hero" aria-labelledby="game-title" style="${escapeAttr(brandStyle(game))}">
        <span class="game-hero-icon${game.iconWide ? " is-wide" : ""}" style="--game-icon:url('${escapeAttr(iconUrl(game))}')" aria-hidden="true"></span>
        <div class="game-hero-copy">
          ${statusText ? `<span class="status-pill ${latest ? "is-latest" : "is-stale"}"><span class="status-dot" aria-hidden="true"></span>${escapeHTML(statusText)}</span>` : ""}
          <h1 id="game-title">${escapeHTML(game.name)}</h1>
          <p class="game-meta">${renderMeta(build, updated, total, engine)}</p>
          <p class="game-note" data-build-note hidden></p>
        </div>
      </section>

      ${sourceTabs}

      <div class="game-toolbar">
        <label class="search-field" for="offset-search">
          ${icon("search")}
          <span class="sr-only">Search ${escapeHTML(game.name)} offsets</span>
          <input id="offset-search" type="search" placeholder="Search offsets..." autocomplete="off" spellcheck="false">
        </label>
        <span class="game-count" data-game-count>${escapeHTML(formatCount(total))} OFFSETS</span>
        ${sections.length ? downloadMenuMarkup() : ""}
      </div>

      <div class="search-results" data-search-results hidden></div>
      <div class="group-list" data-group-list></div>`;

    renderLiveBuild(root, game, build, updated);
    renderStaleBuild(root, game, build);

    const input = $("#offset-search", root);
    const searchResults = $("[data-search-results]", root);
    const groupList = $("[data-group-list]", root);
    const count = $("[data-game-count]", root);
    const downloadMenu = $("[data-download-menu]", root);
    const downloadGame = internal ? { ...game, name: `${game.name} ${activeMode.label}` } : game;

    if (downloadMenu) {
      const meta = {
        build,
        updatedAt: updated ? updated.toISOString() : "",
        engine,
        source: "ketamine.cc",
        upstream: activeMode && activeMode.provider ? activeMode.provider : "",
        count: total
      };

      $$("[data-download]", downloadMenu).forEach((button) => {
        button.addEventListener("click", () => {
          const file = buildDownload(button.getAttribute("data-download"), downloadGame, result, meta);
          if (!file) return;

          saveDownload(file);
          downloadMenu.open = false;
          showToast(`Downloaded ${file.name}`);
        });
      });

      document.addEventListener("click", (event) => {
        if (!downloadMenu.open) return;
        if (event.target instanceof Node && !downloadMenu.contains(event.target)) {
          downloadMenu.open = false;
        }
      });

      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && downloadMenu.open) {
          downloadMenu.open = false;
        }
      });
    }

    if (!sections.length) {
      groupList.innerHTML = `
        <div class="state">
          <h2>No offsets returned</h2>
          <p>The API responded, but this dump does not contain any readable offsets.</p>
        </div>`;
      return;
    }

    const autoOpen = total <= 1200 && displaySections === sections;
    groupList.innerHTML = displaySections
      .map((section, index) =>
        groupMarkup(
          section,
          index,
          section.key === "key-offsets" || (autoOpen || (!keyFields.length && index === 0))
        )
      )
      .join("");

    const groupNodes = $$("[data-group-index]", groupList);

    groupNodes.forEach((node, index) => {
      const section = displaySections[index];
      const body = $("[data-group-body]", node);
      if (!body) return;

      if (node.open) mountGroup(body, section);
      node.addEventListener("toggle", () => {
        if (node.open) mountGroup(body, section);
      });
    });

    function renderSearch(query) {
      const normalized = normalize(query);

      if (!normalized) {
        groupList.hidden = false;
        searchResults.hidden = true;
        searchResults.innerHTML = "";
        if (count) count.textContent = `${formatCount(total)} OFFSETS`;
        return;
      }

      const matches = [];
      let matchTotal = 0;

      for (const section of sections) {
        const fields = section.fields.filter((field) => field.search.includes(normalized));
        if (!fields.length) continue;
        matches.push({ section, fields });
        matchTotal += fields.length;
      }

      groupList.hidden = true;
      searchResults.hidden = false;
      if (count) count.textContent = `${formatCount(matchTotal)} MATCHES`;

      if (!matchTotal) {
        searchResults.innerHTML = `
          <div class="state state-inline">
            <h2>No matches</h2>
            <p>Nothing contains "${escapeHTML(String(query).trim())}".</p>
            <button class="button" type="button" data-clear-search>Clear search</button>
          </div>`;
        return;
      }

      let remainingRows = MAX_SEARCH_ROWS;
      let markup = `<p class="search-summary">${escapeHTML(formatCount(matchTotal))} ${matchTotal === 1 ? "MATCH" : "MATCHES"}</p>`;

      for (const group of matches) {
        if (remainingRows <= 0) break;
        const take = Math.min(group.fields.length, remainingRows);
        markup += `
          <section class="search-group">
            <header class="search-group-head">
              <code>${escapeHTML(group.section.title)}</code>
              <span>${escapeHTML(formatCount(group.fields.length))}</span>
            </header>
            <div class="offset-rows">${group.fields.slice(0, take).map(fieldMarkup).join("")}</div>
          </section>`;
        remainingRows -= take;
      }

      if (matchTotal > MAX_SEARCH_ROWS) {
        markup += `<p class="search-note">Showing the first ${escapeHTML(formatCount(MAX_SEARCH_ROWS))} matches. Add another term to narrow the results.</p>`;
      }

      searchResults.innerHTML = markup;
    }

    if (input) {
      let timer = 0;

      input.addEventListener("input", () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => renderSearch(input.value), 60);
      });

      input.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !input.value) return;
        event.preventDefault();
        input.value = "";
        renderSearch("");
      });

      const params = new URLSearchParams(window.location.search);
      const initialQuery = params.get("q") || "";
      if (initialQuery) {
        input.value = initialQuery;
        renderSearch(initialQuery);
      }

      document.addEventListener("keydown", (event) => {
        if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
        const target = event.target;
        const typing =
          target instanceof HTMLElement &&
          (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
        if (typing) return;
        event.preventDefault();
        input.focus();
      });
    }

    if (searchResults) {
      searchResults.addEventListener("click", (event) => {
        if (!(event.target instanceof Element)) return;
        if (!event.target.closest("[data-clear-search]")) return;
        if (input) {
          input.value = "";
          renderSearch("");
          input.focus();
        }
      });
    }

    if (window.location.hash) {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const target = document.getElementById(id);
      if (target && target.tagName === "DETAILS") {
        target.open = true;
        window.requestAnimationFrame(() => {
          target.scrollIntoView({ block: "start" });
        });
      }
    }
  }

  function initGame() {
    const root = $("[data-game-root]");
    if (!root) return;

    const params = new URLSearchParams(window.location.search);
    const slug = (params.get("game") || "").toLowerCase();
    const game = gameBySlug(slug);

    if (game) {
      const modes = Array.isArray(game.modes) && game.modes.length ? game.modes : null;
      const requestedMode = (params.get("mode") || "").toLowerCase();
      const activeMode = modes
        ? modes.find((mode) => mode.id === requestedMode) || modes[0]
        : null;
      const loadGame = activeMode ? { ...game, ...activeMode } : game;
      const modeLabel = activeMode && activeMode.id !== "external" ? ` ${activeMode.label}` : "";

      document.title = `${game.name}${modeLabel} offsets - Ketamine.cc`;
      showLoading(root, game, activeMode);

      // Mirror-backed games bundle their build and timestamp, so do not block
      // the page on the full live catalog.
      const catalogPromise = game.mirror
        ? Promise.resolve(null)
        : api.loadCatalog().catch((error) => {
            console.warn("Ketamine.cc: catalog unavailable, using the offset dump.", error);
            return null;
          });

      const offsetsPromise = api.loadOffsets(game.slug, null, loadGame);

      Promise.all([catalogPromise, offsetsPromise])
        .then(([catalog, result]) => {
          const entry = catalog ? catalog.find((item) => item.slug === game.slug) : null;
          renderGame(root, game, result, entry, { modes, activeMode });
        })
        .catch((error) => {
          console.error("Ketamine.cc: could not load offsets.", error);
          showError(root, game, activeMode);
        });
      return;
    }

    if (!slug) {
      showMissingGame(root, "");
      return;
    }

    document.title = "Game offsets - Ketamine.cc";
    showLoading(root, { name: slug });

    api.loadCatalog()
      .then(async (catalog) => {
        const entry = catalog.find((item) => item.slug === slug);
        if (!entry) {
          showMissingGame(root, slug);
          return;
        }

        const name = entry.name || entry.slug;
        const liveGame = {
          slug: entry.slug,
          name,
          icon: entry.icon || fallbackIcon(name),
          iconWide: !!entry.iconWide,
          colors: entry.colors,
          source: entry.source,
          engine: entry.engine,
          directory: entry.directory,
          directories: entry.directories
        };

        document.title = `${name} offsets - Ketamine.cc`;
        const result = await api.loadOffsets(entry.slug, entry.endpoint, liveGame);
        renderGame(root, liveGame, result, entry);
      })
      .catch((error) => {
        console.error("Ketamine.cc: could not load offsets.", error);
        showError(root, { name: slug });
      });
  }

  /* ------------------------------------------------------------------------
     Boot
     ---------------------------------------------------------------------- */

  function init() {
    initCopyButtons();

    if (document.body.dataset.page === "home") initHome();
    if (document.body.dataset.page === "game") initGame();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
