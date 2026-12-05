/*
 * Ketamine.cc
 * Keta, the mascot chatbot. Runs entirely in the browser and answers from the
 * catalog plus the same offset dumps the page already uses.
 */

(function () {
  "use strict";

  const config = window.KETAMINE_CONFIG || {};
  const GAMES = Array.isArray(config.games) ? config.games : [];
  const API = window.KETAMINE_API;
  const STORAGE_KEY = "ketamine.mascots";
  const SHOP = "https://www.ketaminecc.website";
  const ASSET = "assets/mascots/mascot-stand.webp";

  const FALLBACK_PRODUCTS = [
    { name: "Weekly License", priceCents: 599, durationDays: 7 },
    { name: "Monthly License", priceCents: 1599, durationDays: 30 },
    { name: "Lifetime License", priceCents: 3000, durationDays: null }
  ];

  const PRODUCTS = [
    [/product|products|sell|selling|license|licence|price|prices|cost|buy|purchase|plan|plans|shop|store|subscription|offer/i, "products"],
    [/refund|refunded/i, "refund"],
    [/\bkey\b|\bkeys\b|order|delivery|deliver|dashboard|login|account/i, "key"]
  ];

  const ALIASES = {
    rust: ["rust"],
    cs2: ["cs2", "cs go", "csgo", "counter strike", "counterstrike", "counter-strike"],
    valorant: ["valorant", "val"],
    apex: ["apex", "apex legends"],
    fortnite: ["fortnite", "fort", "fn"],
    deadlock: ["deadlock"],
    fivem: ["fivem", "five m", "gta", "gta v", "gta5"],
    roblox: ["roblox", "rbx"],
    overwatch2: ["overwatch 2", "overwatch", "ow2", "ow"],
    bloodstrike: ["blood strike", "bloodstrike"],
    robrun: ["rob run", "robrun"],
    dayz: ["dayz", "day z"],
    retrac: ["retrac"],
    wardogs: ["wardogs", "war dogs"],
    r6: ["rainbow six", "rainbow 6", "r6", "siege"]
  };

  const FILLERS = new Set([
    "a", "an", "the", "for", "in", "on", "of", "at", "to", "is", "are", "was",
    "where", "wheres", "what", "whats", "which", "who", "how", "do", "does",
    "can", "could", "please", "show", "me", "tell", "find", "locate", "lookup",
    "offset", "offsets", "value", "address", "current", "s", "its", "it"
  ]);

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  function escapeHTML(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalize(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/['\u2019]/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function money(cents) {
    const value = Number(cents);
    return Number.isFinite(value) ? `$${(value / 100).toFixed(2)}` : "";
  }

  function productList() {
    if (Array.isArray(window.KETAMINE_PRODUCTS) && window.KETAMINE_PRODUCTS.length) {
      return window.KETAMINE_PRODUCTS;
    }
    return FALLBACK_PRODUCTS;
  }

  function productBullets() {
    return productList()
      .map((product) => {
        const name = escapeHTML(product.name || "License");
        const price = money(product.priceCents);
        const days = product.durationDays == null ? null : Number(product.durationDays);
        const term = days == null || !Number.isFinite(days)
          ? "lifetime access"
          : `${days} day${days === 1 ? "" : "s"}`;
        return `<li><strong>${name}</strong>${price ? ` - ${escapeHTML(price)}` : ""}<span>${escapeHTML(term)}</span></li>`;
      })
      .join("");
  }

  function aliasesFor(game) {
    const list = [game.slug, game.name].concat(ALIASES[game.slug] || []);
    return list
      .map((value) => normalize(value))
      .filter((value) => value.length > 1)
      .sort((first, second) => second.length - first.length);
  }

  function findGame(text) {
    const haystack = ` ${normalize(text)} `;
    let best = null;

    for (const game of GAMES) {
      for (const alias of aliasesFor(game)) {
        if (!alias || !haystack.includes(` ${alias} `)) continue;
        if (!best || alias.length > best.alias.length) best = { game, alias };
      }
    }

    return best;
  }

  function searchTerm(text, match) {
    const tokens = normalize(text).split(" ").filter(Boolean);
    const aliasTokens = new Set(match ? normalize(match.alias).split(" ") : []);
    return tokens
      .filter((token) => !FILLERS.has(token) && !aliasTokens.has(token))
      .join(" ")
      .trim();
  }

  function fieldHaystack(field) {
    return normalize(`${field.section || ""} ${field.name || ""} ${field.path || ""}`);
  }

  function stem(token) {
    return token.length > 4 && token.endsWith("s") ? token.slice(0, -1) : token;
  }

  function searchFields(sections, term) {
    const needle = normalize(term);
    if (!needle) return [];
    const compact = needle.replace(/\s+/g, "");
    const tokens = needle.split(" ").filter(Boolean).map(stem);
    const matches = [];

    for (const section of sections || []) {
      for (const field of section.fields || []) {
        const name = normalize(field.name);
        const hay = fieldHaystack(field);
        const hayCompact = hay.replace(/\s+/g, "");
        let score = 0;

        if (name === needle || name === compact) {
          score = 1000;
        } else if (name.includes(needle) || name.includes(compact)) {
          score = 850 - Math.min(name.length, 80);
        } else if (hay.includes(needle) || hayCompact.includes(compact)) {
          score = 640 - Math.min(field.path ? field.path.length : 0, 160);
        } else if (tokens.length && tokens.every((token) => hayCompact.includes(token))) {
          score = 460 + tokens.length * 12 - Math.min(name.length, 80);
        }

        if (score) {
          matches.push({ field, score: score + (Number(field.importance) || 0) });
        }
      }
    }

    matches.sort(
      (first, second) =>
        second.score - first.score ||
        String(first.field.name).localeCompare(String(second.field.name))
    );

    const seen = new Set();
    return matches
      .filter((match) => {
        const key = match.field.path || match.field.name;
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 5)
      .map((match) => match.field);
  }

  const RELATED_TERMS = [
    [/viewmatrix/, ["matrix", "camera"]],
    [/bonematrix/, ["bone", "matrix"]],
    [/entitylist/, ["entity", "list"]],
    [/localplayer/, ["local", "player"]],
    [/gworld/, ["world"]],
    [/camera/, ["camera"]],
    [/player/, ["player"]]
  ];

  function relatedFields(sections, term) {
    const compact = normalize(term).replace(/\s+/g, "");
    const terms = [];
    for (const [pattern, values] of RELATED_TERMS) {
      if (!pattern.test(compact)) continue;
      for (const value of values) {
        if (!terms.includes(value)) terms.push(value);
      }
    }

    const seen = new Set();
    const fields = [];
    for (const value of terms) {
      for (const field of searchFields(sections, value)) {
        const key = normalize(field.name);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        fields.push(field);
        if (fields.length === 4) return fields;
      }
    }
    return fields;
  }

  function gameHref(game, term) {
    const suffix = term ? `&q=${encodeURIComponent(term)}` : "";
    return `game.html?game=${encodeURIComponent(game.slug)}${suffix}`;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    fallbackCopy(text);
    return Promise.resolve();
  }

  function fallbackCopy(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
    } catch (error) {
      /* ignore */
    }
    area.remove();
  }

  function parsePageData() {
    const data = window.KETAMINE_PAGE_DATA;
    if (!data || !data.game || !data.result) return null;
    return data;
  }

  const dataCache = new Map();

  function loadGameData(game) {
    const page = parsePageData();
    if (page && page.game.slug === game.slug) return Promise.resolve(page);
    if (dataCache.has(game.slug)) return dataCache.get(game.slug);
    if (!API) return Promise.reject(new Error("The offsets client is not loaded."));

    const mode = Array.isArray(game.modes) && game.modes.length ? game.modes[0] : null;
    const definition = mode ? Object.assign({}, game, mode) : game;
    const request = API.loadOffsets(game.slug, null, definition).then((result) => ({
      game,
      result,
      build: result.build,
      engine: result.engine,
      updatedAt: result.updatedAt,
      total: result.total,
      mode
    }));

    dataCache.set(game.slug, request);
    request.catch(() => dataCache.delete(game.slug));
    return request;
  }

  function resultRows(fields) {
    return fields
      .map((field) => {
        const section = field.section || "General";
        const value = field.value == null ? "" : String(field.value);
        const copy = `${field.path || `${section}.${field.name}`} = ${value}`;
        return `
          <button class="mascot-result" type="button" data-mascot-copy="${escapeHTML(copy)}" title="Copy ${escapeHTML(copy)}">
            <span class="mascot-result-name"><code>${escapeHTML(field.name)}</code><small>${escapeHTML(section)}</small></span>
            <code class="mascot-result-value">${escapeHTML(value)}</code>
          </button>`;
      })
      .join("");
  }

  async function offsetAnswer(game, term) {
    const href = gameHref(game, term);
    let data = null;

    try {
      data = await loadGameData(game);
    } catch (error) {
      return `<p>I couldn't load <strong>${escapeHTML(game.name)}</strong>'s dump right now.</p>
        <p><a class="mascot-link" href="${escapeHTML(href)}">Open the search page and try again</a></p>`;
    }

    const sections = data && data.result ? data.result.sections : [];
    const total = data && data.result ? data.result.total : 0;
    const build = (data && (data.build || data.result.build)) || "";

    if (!sections || !sections.length) {
      return `<p>I loaded <strong>${escapeHTML(game.name)}</strong> but the dump has no readable offsets.</p>
        <p><a class="mascot-link" href="${escapeHTML(href)}">Open the offset page</a></p>`;
    }

    const matches = searchFields(sections, term);
    if (!matches.length) {
      const related = relatedFields(sections, term);
      if (related.length) {
        return `<p>I couldn't find an exact <strong>${escapeHTML(term)}</strong> in <strong>${escapeHTML(game.name)}</strong>${build ? ` (build <code>${escapeHTML(build)}</code>)` : ""}. Closest matches:</p>
          <div class="mascot-results">${resultRows(related)}</div>
          <p class="mascot-hint">Tap an offset to copy it. <a class="mascot-link" href="${escapeHTML(href)}">Search all ${escapeHTML(Number(total).toLocaleString("en-US"))} offsets</a></p>`;
      }

      return `<p>I checked <strong>${escapeHTML(game.name)}</strong>${build ? ` (build <code>${escapeHTML(build)}</code>)` : ""} and didn't find <strong>${escapeHTML(term)}</strong>.</p>
        <p>The dump may use a different name. <a class="mascot-link" href="${escapeHTML(href)}">Search all ${escapeHTML(Number(total).toLocaleString("en-US"))} offsets</a></p>`;
    }

    return `<p><strong>${escapeHTML(game.name)}</strong>${build ? ` <code>${escapeHTML(build)}</code>` : ""} - ${matches.length} match${matches.length === 1 ? "" : "es"}:</p>
      <div class="mascot-results">${resultRows(matches)}</div>
      <p class="mascot-hint">Tap an offset to copy it. <a class="mascot-link" href="${escapeHTML(href)}">Open this search</a></p>`;
  }

  function productsAnswer() {
    return `<p>Ketamine.cc provides <strong>free live game offsets</strong> and <strong>encrypted CS2 licenses</strong> in the shop.</p>
      <ul class="mascot-products">${productBullets()}</ul>
      <p class="mascot-hint">Keys are delivered instantly after checkout.</p>
      <div class="mascot-actions">
        <a class="mascot-button mascot-button--primary" href="${SHOP}/#products">Browse licenses</a>
        <a class="mascot-button" href="index.html">Browse offsets</a>
      </div>`;
  }

  function keyAnswer() {
    return `<p>Your key appears right after checkout and is saved to your dashboard.</p>
      <div class="mascot-actions">
        <a class="mascot-button mascot-button--primary" href="${SHOP}/dashboard.html">Open dashboard</a>
        <a class="mascot-button" href="${SHOP}/#questions">Support</a>
      </div>`;
  }

  function refundAnswer() {
    return `<p>Licensing errors are refunded. Refunded keys are revoked, so they stop working immediately.</p>
      <p class="mascot-hint">Still stuck? <a class="mascot-link" href="${SHOP}/#questions">Contact support</a>.</p>`;
  }

  function supportAnswer() {
    return `<p>Support lives on the shop's Questions section.</p>
      <div class="mascot-actions">
        <a class="mascot-button mascot-button--primary" href="${SHOP}/#questions">Support &amp; Discord</a>
        <a class="mascot-button" href="mailto:support@ketaminecc.site">Email support</a>
      </div>`;
  }

  function gameListAnswer() {
    const links = GAMES.map(
      (game) => `<a href="${escapeHTML(gameHref(game))}">${escapeHTML(game.name)}</a>`
    ).join(", ");
    return `<p>I can look up ${GAMES.length} games:</p>
      <p class="mascot-game-list">${links}</p>
      <p class="mascot-hint">Ask something like “Where's Fortnite's ViewMatrix?”</p>`;
  }

  function gameOverviewAnswer(game) {
    return `<p><strong>${escapeHTML(game.name)}</strong> is in the index. Open the page to search every offset or download them as .h, .cpp, .json, .txt, or .csv.</p>
      <div class="mascot-actions">
        <a class="mascot-button mascot-button--primary" href="${escapeHTML(gameHref(game))}">Open ${escapeHTML(game.name)} offsets</a>
      </div>
      <p class="mascot-hint">You can also ask for a field, like “${escapeHTML(game.name)} GWorld”.</p>`;
  }

  function offsetHelpAnswer() {
    return `<p>Ask me for a game and a field, for example:</p>
      <ul class="mascot-list">
        <li>“Where's Fortnite's ViewMatrix?”</li>
        <li>“Where is CS2's dwEntityList?”</li>
        <li>“Find Rust BasePlayer offsets”</li>
      </ul>
      <p class="mascot-hint">On a game page I search the dump that is already loaded.</p>`;
  }

  function fallbackAnswer() {
    return `<p>I didn't quite catch that. I'm best at:</p>
      <ul class="mascot-list">
        <li>Finding an offset, like “Where's Fortnite's ViewMatrix?”</li>
        <li>Explaining products and licenses</li>
        <li>Keys, refunds, and support</li>
      </ul>`;
  }

  function isGreeting(text) {
    return /^(?:hi|hii+|hey+|hello|yo|sup|good (?:morning|evening)|how are you)\b/i.test(text.trim());
  }

  function isThanks(text) {
    return /\b(?:thanks|thank you|ty|thx|cheers)\b/i.test(text);
  }

  async function answer(text) {
    const trimmed = text.trim();
    if (!trimmed) return fallbackAnswer();

    for (const [pattern, kind] of PRODUCTS) {
      if (!pattern.test(trimmed)) continue;
      if (kind === "products") return productsAnswer();
      if (kind === "key") return keyAnswer();
      if (kind === "refund") return refundAnswer();
    }

    let match = findGame(trimmed);
    let term = match ? searchTerm(trimmed, match) : "";

    // On a game page, "where is gworld" means the game that is already open.
    if (!match) {
      const page = parsePageData();
      if (page && /\b(?:where|wheres|whats|find|locate|offset|gworld|viewmatrix|view matrix|matrix|entity|player|camera|bone)\b/i.test(trimmed)) {
        const pageTerm = searchTerm(trimmed, null);
        if (pageTerm) {
          match = { game: page.game, alias: "" };
          term = pageTerm;
        }
      }
    }

    if (match && term) return offsetAnswer(match.game, term);
    if (match) return gameOverviewAnswer(match.game);

    if (/\b(?:support|contact|discord|email|help)\b/i.test(trimmed)) return supportAnswer();
    if (/\b(?:games|which game|what game|supported|list)\b/i.test(trimmed)) return gameListAnswer();
    if (/\b(?:offset|offsets|viewmatrix|view matrix|gworld|entitylist|entity list|bone|matrix)\b/i.test(trimmed)) {
      return offsetHelpAnswer();
    }
    if (isGreeting(trimmed)) {
      return `<p>Hiii! I'm <strong>Keta</strong>. Ask me for an offset, a product, or support.</p>
        <p class="mascot-hint">Try “Where's Fortnite's ViewMatrix?” or “What products do you sell?”</p>`;
    }
    if (isThanks(trimmed)) return `<p>Anytime! Good luck out there. ♡</p>`;

    if (/\b(?:product|sell|license|price|buy|shop|cost|what do you)\b/i.test(trimmed)) {
      return productsAnswer();
    }
    if (/\b(?:offset|offsets|viewmatrix|matrix|entity|player|camera|gworld)\b/i.test(trimmed)) {
      return offsetHelpAnswer();
    }

    return fallbackAnswer();
  }

  /* ------------------------------------------------------------------------
     Chat UI
     ---------------------------------------------------------------------- */

  let wrap = null;
  let panel = null;
  let log = null;
  let input = null;
  let openButton = null;
  let closeButton = null;
  let suggestions = null;
  let toggle = null;
  let started = false;
  let lastFocus = null;

  const AVATAR = `<img src="${ASSET}" alt="" width="245" height="760" decoding="async">`;

  function buildChat() {
    wrap = document.createElement("div");
    wrap.className = "mascot-chat";
    wrap.innerHTML = `
      <button class="mascot-chat-launcher" type="button" data-mascot-chat-open aria-haspopup="dialog" aria-controls="mascot-chat-panel" aria-expanded="false" aria-label="Chat with Keta">
        <span class="mascot-chat-bubble">Ask me</span>
        <span class="mascot-chat-avatar">${AVATAR}</span>
      </button>
      <section class="mascot-chat-panel" id="mascot-chat-panel" data-mascot-chat-panel role="dialog" aria-modal="false" aria-labelledby="mascot-chat-title" hidden>
        <header class="mascot-chat-head">
          <span class="mascot-chat-avatar mascot-chat-avatar--small">${AVATAR}</span>
          <span class="mascot-chat-heading">
            <strong id="mascot-chat-title">Keta</strong>
            <small>Offsets, licenses &amp; support</small>
          </span>
          <button class="mascot-chat-close" type="button" data-mascot-chat-close aria-label="Close chat">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 6 12 12"></path><path d="m18 6-12 12"></path></svg>
          </button>
        </header>
        <div class="mascot-chat-log" data-mascot-chat-log role="log" aria-live="polite" aria-relevant="additions"></div>
        <div class="mascot-chat-suggestions" data-mascot-chat-suggestions></div>
        <form class="mascot-chat-form" data-mascot-chat-form>
          <label class="sr-only" for="mascot-chat-input">Ask Keta a question</label>
          <input id="mascot-chat-input" type="text" maxlength="240" autocomplete="off" placeholder="Ask about offsets, products, support..." data-mascot-chat-input>
          <button class="mascot-chat-send" type="submit" aria-label="Send message">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m4 12 16-8-6 16-2.5-6.5L4 12Z"></path><path d="m11.5 13.5 3-3"></path></svg>
          </button>
        </form>
      </section>`;
    document.body.appendChild(wrap);

    panel = $("[data-mascot-chat-panel]", wrap);
    log = $("[data-mascot-chat-log]", wrap);
    input = $("[data-mascot-chat-input]", wrap);
    openButton = $("[data-mascot-chat-open]", wrap);
    closeButton = $("[data-mascot-chat-close]", wrap);
    suggestions = $("[data-mascot-chat-suggestions]", wrap);

    const prompts = [
      "Where's Fortnite's ViewMatrix?",
      "What products do you sell?",
      "Where is my key?"
    ];

    suggestions.innerHTML = prompts
      .map(
        (prompt) =>
          `<button class="mascot-suggestion" type="button" data-mascot-ask="${escapeHTML(prompt)}">${escapeHTML(prompt)}</button>`
      )
      .join("");

    openButton.addEventListener("click", () => {
      if (wrap.classList.contains("is-open")) closeChat();
      else openChat();
    });

    closeButton.addEventListener("click", () => closeChat(true));
    document.addEventListener("click", (event) => {
      if (!wrap.classList.contains("is-open")) return;
      if (event.target instanceof Node && wrap.contains(event.target)) return;
      closeChat();
    });

    document.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      const ask = event.target.closest("[data-mascot-ask]");
      if (ask) {
        send(ask.getAttribute("data-mascot-ask") || "");
        return;
      }
      const copy = event.target.closest("[data-mascot-copy]");
      if (copy) {
        const text = copy.getAttribute("data-mascot-copy") || "";
        copyText(text).then(() => {
          copy.classList.add("is-copied");
          window.setTimeout(() => copy.classList.remove("is-copied"), 1200);
        });
      }
    });

    $("[data-mascot-chat-form]", wrap).addEventListener("submit", (event) => {
      event.preventDefault();
      send(input.value);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !wrap.classList.contains("is-open")) return;
      event.preventDefault();
      closeChat(true);
    });
  }

  function appendMessage(role, html, typing) {
    const message = document.createElement("div");
    message.className = `mascot-message mascot-message--${role}${typing ? " is-typing" : ""}`;
    if (role === "assistant") {
      message.innerHTML = `<span class="mascot-message-avatar">${AVATAR}</span><div class="mascot-message-body">${html}</div>`;
    } else {
      message.innerHTML = `<div class="mascot-message-body">${html}</div>`;
    }
    log.appendChild(message);

    while (log.children.length > 40) log.removeChild(log.firstElementChild);
    log.scrollTop = log.scrollHeight;
    return message;
  }

  function typingMarkup() {
    return `<span class="mascot-typing" aria-label="Keta is typing"><i></i><i></i><i></i></span>`;
  }

  function delay(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  async function send(value) {
    const text = String(value || "").trim();
    if (!text) return;

    if (!started) startChat();
    hideSuggestions();
    appendMessage("user", escapeHTML(text));
    input.value = "";
    input.focus();

    const pending = appendMessage("assistant", typingMarkup(), true);
    try {
      const [html] = await Promise.all([answer(text), delay(240)]);
      pending.classList.remove("is-typing");
      $(".mascot-message-body", pending).innerHTML = html;
    } catch (error) {
      console.error("Ketamine.cc: mascot chat failed.", error);
      pending.classList.remove("is-typing");
      $(".mascot-message-body", pending).innerHTML =
        `<p>Something went wrong on my end. Try opening the game page and searching there.</p>`;
    }

    log.scrollTop = log.scrollHeight;
  }

  function hideSuggestions() {
    if (suggestions) suggestions.hidden = true;
  }

  function startChat() {
    if (started) return;
    started = true;
    appendMessage(
      "assistant",
      `<p>Hiii! I'm <strong>Keta</strong>, the Ketamine.cc mascot. I can find offsets, explain licenses, and point you to support.</p>
       <p class="mascot-hint">Try “Where's Fortnite's ViewMatrix?” or “What products do you sell?”</p>`
    );
  }

  function openChat() {
    if (!wrap || !panel) return;
    lastFocus = document.activeElement;
    if (!started) startChat();
    panel.hidden = false;
    wrap.classList.add("is-open");
    openButton.setAttribute("aria-expanded", "true");
    openButton.setAttribute("aria-label", "Close chat");
    window.requestAnimationFrame(() => input.focus());
  }

  function closeChat(restoreFocus) {
    if (!wrap || !panel) return;
    panel.hidden = true;
    wrap.classList.remove("is-open");
    openButton.setAttribute("aria-expanded", "false");
    openButton.setAttribute("aria-label", "Chat with Keta");
    if (restoreFocus) {
      const target = lastFocus instanceof HTMLElement && document.contains(lastFocus) ? lastFocus : openButton;
      target.focus();
    }
  }

  /* ------------------------------------------------------------------------
     Mascot preference
     ---------------------------------------------------------------------- */

  function readPreference() {
    try {
      return localStorage.getItem(STORAGE_KEY) !== "off";
    } catch (error) {
      return true;
    }
  }

  function writePreference(enabled) {
    try {
      localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
    } catch (error) {
      /* private mode */
    }
  }

  function applyPreference(enabled) {
    document.documentElement.dataset.mascots = enabled ? "on" : "off";
    if (!toggle) return;
    toggle.setAttribute("aria-pressed", enabled ? "true" : "false");
    const label = enabled ? "Hide mascots" : "Show mascots";
    toggle.setAttribute("aria-label", label);
    toggle.setAttribute("title", label);
    if (!enabled) closeChat();
  }

  function initToggle() {
    toggle = $("[data-mascot-toggle]");
    if (!toggle) return;
    applyPreference(readPreference());
    toggle.addEventListener("click", () => {
      const enabled = toggle.getAttribute("aria-pressed") !== "true";
      writePreference(enabled);
      applyPreference(enabled);
    });
    window.addEventListener("storage", (event) => {
      if (event.key !== STORAGE_KEY) return;
      applyPreference(event.newValue !== "off");
    });
  }

  function init() {
    if (document.body.dataset.page !== "home" && document.body.dataset.page !== "game") return;
    initToggle();
    buildChat();
    // The preference script runs before the body, this keeps the first paint
    // consistent if it was blocked or storage changed in another tab.
    applyPreference(readPreference());
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
