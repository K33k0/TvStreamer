// TvStreamer background worker: watches network traffic for video streams, and sends them to the TV.
import {
  classify, cookieDomainsFor, cookieMatchesHost, describe, forwardableHeaders, hostOf,
  isMediaRequest, looksLikeLicense, pickStream, pickSubtitles, resolveRedirects, sessionHeaders, subtitleType,
} from "./lib/streams.js";
import { TvClient, pairWithTv } from "./lib/tv.js";
import { scan, subnetsToSearch } from "./lib/discover.js";

const PROBE_TIMEOUT_MS = 2000;

/** Resolves to `fallback` if the promise takes too long (a stuck frame can stall executeScript forever). */
function withTimeout(promise, ms, fallback) {
  return Promise.race([promise, new Promise((r) => setTimeout(() => r(fallback), ms))]);
}

const MAX_STREAMS = 40;
const MAX_HOSTS = 20;
const MIME = { hls: "application/x-mpegURL", dash: "application/dash+xml" };

// ---------- Per-tab stream detection ----------

const tabCache = new Map(); // tabId -> { streams, hosts, license }
const pendingRequests = new Map(); // requestId -> { headers, method }

async function tabState(tabId) {
  if (!tabCache.has(tabId)) {
    const key = `tab:${tabId}`;
    const stored = (await chrome.storage.session.get(key))[key];
    if (!tabCache.has(tabId)) tabCache.set(tabId, stored || { streams: [], hosts: [], sessions: {}, license: null, subtitles: [] });
  }
  return tabCache.get(tabId);
}

function saveTab(tabId) {
  const state = tabCache.get(tabId);
  if (state) chrome.storage.session.set({ [`tab:${tabId}`]: state });
}

function resetTab(tabId) {
  tabCache.set(tabId, { streams: [], hosts: [], sessions: {}, license: null, subtitles: [] });
  chrome.storage.session.remove(`tab:${tabId}`);
}

async function recordStream(tabId, url, kind, headers) {
  const state = await tabState(tabId);
  const existing = state.streams.find((s) => s.url === url);
  if (existing) {
    existing.headers = headers; // keep the freshest auth headers
  } else {
    state.streams.push({ url, kind, headers, time: Date.now() });
    if (state.streams.length > MAX_STREAMS) state.streams.shift();
  }
  addHost(state, hostOf(url));
  saveTab(tabId);
}

/** Keeps the latest headers (cookies included) the browser sent to each server that served video. */
async function recordSession(tabId, host, requestHeaders) {
  if (!host) return;
  const state = await tabState(tabId);
  state.sessions ||= {};
  const headers = sessionHeaders(requestHeaders);
  if (JSON.stringify(state.sessions[host]) === JSON.stringify(headers)) return;
  state.sessions[host] = headers;
  const hosts = Object.keys(state.sessions);
  if (hosts.length > MAX_HOSTS) delete state.sessions[hosts[0]];
  saveTab(tabId);
}

/** Remembers a subtitle file the page loaded (most recent last). */
async function recordSubtitle(tabId, url, mimeType) {
  const state = await tabState(tabId);
  state.subtitles ||= [];
  if (state.subtitles.some((s) => s.url === url)) return;
  state.subtitles.push({ url, mimeType });
  if (state.subtitles.length > 10) state.subtitles.shift();
  saveTab(tabId);
}

function addHost(state, host) {
  if (!host || state.hosts.includes(host)) return false;
  state.hosts.push(host);
  if (state.hosts.length > MAX_HOSTS) state.hosts.shift();
  return true;
}

const filter = { urls: ["<all_urls>"], types: ["xmlhttprequest", "media", "other"] };

chrome.webRequest.onBeforeSendHeaders.addListener(
  (d) => {
    if (d.tabId < 0) return;
    pendingRequests.set(d.requestId, { headers: d.requestHeaders || [], method: d.method });
    if (pendingRequests.size > 1000) pendingRequests.delete(pendingRequests.keys().next().value);
    if (looksLikeLicense(d.url, d.method)) {
      tabState(d.tabId).then((state) => {
        state.license = { url: d.url, headers: forwardableHeaders(d.requestHeaders) };
        saveTab(d.tabId);
      });
    }
  },
  filter,
  ["requestHeaders", "extraHeaders"],
);

chrome.webRequest.onHeadersReceived.addListener(
  (d) => {
    if (d.tabId < 0) return;
    if (d.statusCode >= 300 && d.statusCode < 400) {
      // Keep this hop's session too, then wait for the redirect target.
      const hop = pendingRequests.get(d.requestId);
      if (hop && (d.type === "media" || isMediaRequest(d.url))) recordSession(d.tabId, hostOf(d.url), hop.headers);
      return;
    }
    const req = pendingRequests.get(d.requestId);
    pendingRequests.delete(d.requestId);
    if (d.statusCode >= 400) return;
    const contentType = (d.responseHeaders || []).find((h) => h.name.toLowerCase() === "content-type")?.value || "";
    const kind = classify(d.url, contentType, d.type);
    const subtitle = subtitleType(d.url, contentType);
    if (subtitle) {
      recordSubtitle(d.tabId, d.url, subtitle);
      if (req) recordSession(d.tabId, hostOf(d.url), req.headers);
    }
    if (kind) {
      recordStream(d.tabId, d.url, kind, forwardableHeaders(req?.headers));
    } else if (isMediaRequest(d.url, contentType)) {
      tabState(d.tabId).then((state) => { if (addHost(state, hostOf(d.url))) saveTab(d.tabId); });
    }
    if ((kind || isMediaRequest(d.url, contentType)) && req) recordSession(d.tabId, hostOf(d.url), req.headers);
  },
  filter,
  ["responseHeaders"],
);

chrome.webRequest.onErrorOccurred.addListener((d) => pendingRequests.delete(d.requestId), filter);

// Remember where video requests were redirected, so the TV can skip straight to the final address.
chrome.webRequest.onBeforeRedirect.addListener(
  (d) => {
    if (d.tabId < 0 || !d.redirectUrl) return;
    if (d.type !== "media" && !isMediaRequest(d.url) && !classify(d.url)) return;
    tabState(d.tabId).then((state) => {
      state.redirects ||= {};
      state.redirects[d.url] = d.redirectUrl;
      const keys = Object.keys(state.redirects);
      if (keys.length > 50) delete state.redirects[keys[0]];
      saveTab(d.tabId);
    });
  },
  filter,
);

// A new page in the tab: forget the old page's streams.
chrome.webRequest.onBeforeRequest.addListener(
  (d) => { if (d.tabId >= 0) resetTab(d.tabId); },
  { urls: ["<all_urls>"], types: ["main_frame"] },
);
chrome.tabs.onRemoved.addListener((tabId) => {
  tabCache.delete(tabId);
  chrome.storage.session.remove(`tab:${tabId}`);
});

// ---------- The video element on the page ----------

// Runs inside the page (every frame). Finds the main <video>, including ones inside open shadow roots.
function pageVideo(action, value) {
  const videos = [];
  const walk = (root) => {
    root.querySelectorAll("video").forEach((v) => videos.push(v));
    root.querySelectorAll("*").forEach((el) => { if (el.shadowRoot) walk(el.shadowRoot); });
  };
  walk(document);
  const score = (v) => {
    const r = v.getBoundingClientRect();
    const playing = !v.paused && !v.ended && v.readyState > 2;
    return (playing ? 1e9 : 0) + (v.currentSrc ? 1e8 : 0) + r.width * r.height;
  };
  const video = videos.sort((a, b) => score(b) - score(a))[0];
  if (!video) return null;
  if (action === "pause") video.pause();
  if (action === "play") video.play().catch(() => {});
  if (action === "seek" && Number.isFinite(value)) video.currentTime = value;
  const r = video.getBoundingClientRect();
  // Subtitle tracks: by address when a <track> element names a file, otherwise the cues the page
  // loaded into the track (players that add subtitles from script).
  const trackElements = [...video.querySelectorAll("track")];
  const tracks = [...(video.textTracks || [])]
    .filter((t) => t.kind === "subtitles" || t.kind === "captions")
    .slice(0, 8)
    .map((t) => {
      const el = trackElements.find((e) => e.track === t);
      const cues = action === "subtitles" && !el?.src && t.cues ? [...t.cues].slice(0, 5000).map((c) => ({ start: c.startTime, end: c.endTime, text: c.text || "" })) : [];
      return { src: el?.src || "", language: t.language || el?.srclang || "", label: t.label || "", showing: t.mode === "showing", cues };
    });
  return {
    src: video.currentSrc || video.src || "",
    time: video.currentTime,
    duration: Number.isFinite(video.duration) ? video.duration : null,
    live: video.duration === Infinity,
    paused: video.paused,
    encrypted: !!video.mediaKeys,
    area: r.width * r.height,
    playing: !video.paused && !video.ended,
    tracks,
  };
}

/** Finds the best video across all frames of a tab. */
async function probeTab(tabId) {
  let results = [];
  try {
    results = await withTimeout(
      chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: pageVideo, args: [null, null] }),
      PROBE_TIMEOUT_MS, [],
    );
    if (!results.length) {
      // Some frame didn't answer in time; at least check the top frame.
      results = await withTimeout(
        chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, func: pageVideo, args: [null, null] }),
        PROBE_TIMEOUT_MS, [],
      );
    }
  } catch {
    return null; // e.g. chrome:// pages
  }
  const found = results.filter((r) => r.result).map((r) => ({ ...r.result, frameId: r.frameId }));
  found.sort((a, b) => (b.playing - a.playing) || (b.area - a.area));
  return found[0] || null;
}

async function controlPageVideo(tabId, frameId, action, value) {
  try {
    const [r] = await withTimeout(
      chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func: pageVideo, args: [action, value ?? null] }),
      PROBE_TIMEOUT_MS, [],
    );
    return r?.result || null;
  } catch {
    return null;
  }
}

// ---------- Settings and the TV ----------

async function settings() {
  return (await chrome.storage.local.get({ tvBase: "", token: "", tvName: "", tvId: "" }));
}

/**
 * A client for the paired TV. If nothing answers at its saved address (the router gave the TV a
 * new IP), it searches the network for the same TV by id, saves the new address and retries.
 */
async function tvClient() {
  const s = await settings();
  if (!s.tvBase || !s.token) throw new Error("Pair with your TV first: open the TvStreamer popup.");
  const client = new TvClient(s.tvBase, s.token);
  const request = client.request.bind(client);
  client.request = async (...args) => {
    try {
      return await request(...args);
    } catch (e) {
      if (!e.unreachable || !s.tvId) throw e;
      const base = await relocate(s);
      if (!base || base === client.base) throw e;
      client.base = base;
      return request(...args);
    }
  };
  return client;
}

const RELOCATE_COOLDOWN_MS = 60_000;
let relocating = null;
let lastFailedRelocate = 0;

/** Finds the paired TV at a new address. One search at a time, and not again for a minute after a miss. */
function relocate(s) {
  if (relocating) return relocating;
  if (Date.now() - lastFailedRelocate < RELOCATE_COOLDOWN_MS) return Promise.resolve(null);
  relocating = (async () => {
    const found = await scan(await subnetsToSearch([s.tvBase]), { firstHost: s.tvBase, stopWhen: (tv) => tv.id === s.tvId });
    const tv = found.find((t) => t.id === s.tvId);
    if (!tv) {
      lastFailedRelocate = Date.now();
      return null;
    }
    await chrome.storage.local.set({ tvBase: tv.base, tvName: tv.name || s.tvName });
    return tv.base;
  })().finally(() => { relocating = null; });
  return relocating;
}

/**
 * Cookies for a domain, including partitioned ones: a video player embedded from another site
 * keeps its cookies in a separate partition that a plain getAll() leaves out.
 */
async function allCookies(domain) {
  try {
    return await chrome.cookies.getAll({ domain, partitionKey: {} });
  } catch {
    return chrome.cookies.getAll({ domain }); // browsers without cookie partitioning
  }
}

async function collectCookies(hosts) {
  const byKey = new Map();
  for (const host of new Set(hosts.filter(Boolean))) {
    for (const domain of cookieDomainsFor(host)) {
      for (const c of await allCookies(domain)) {
        if (!cookieMatchesHost(host, c)) continue;
        byKey.set(`${c.name}|${c.domain}|${c.path}`, {
          name: c.name, value: c.value, domain: c.domain, path: c.path, hostOnly: c.hostOnly, secure: c.secure,
        });
      }
    }
  }
  return [...byKey.values()];
}

/**
 * Sends the tab's video to the TV. `streamUrl` overrides the automatic choice. `mode` is
 * "replace" (play on screen `slot`, by default the one with sound), "new" (open another
 * screen) or "queue" (play after what's on screen `slot`).
 */
async function sendTab(tab, { streamUrl, mode = "replace", slot } = {}) {
  const tv = await tvClient();
  const video = await probeTab(tab.id);
  const state = await tabState(tab.id);

  let stream;
  if (streamUrl) {
    stream = state.streams.find((s) => s.url === streamUrl) || { url: streamUrl, kind: classify(streamUrl) || "file", headers: {} };
  } else if (video && /^https?:/i.test(video.src)) {
    // A plain <video src="..."> - play that exact file.
    stream = state.streams.find((s) => s.url === video.src) || { url: video.src, kind: classify(video.src) || "file", headers: {} };
  } else {
    stream = pickStream(state.streams);
  }
  if (!stream) {
    throw new Error("No video stream found on this page yet. Start the video playing for a few seconds, then try again.");
  }
  // If the browser was redirected (e.g. from a protected link to a CDN), send the final address:
  // the first hop may be behind a bot check that only a real browser passes.
  const finalUrl = resolveRedirects(stream.url, state.redirects);
  if (finalUrl !== stream.url) {
    const seen = state.streams.find((s) => s.url === finalUrl);
    stream = { url: finalUrl, kind: seen?.kind || classify(finalUrl) || stream.kind, headers: { ...stream.headers, ...seen?.headers } };
  }

  const headers = { ...stream.headers };
  if (!Object.keys(headers).some((h) => h.toLowerCase() === "referer") && tab.url) headers.Referer = tab.url;

  const cast = {
    url: stream.url,
    mimeType: MIME[stream.kind],
    title: tab.title || "Video",
    pageUrl: tab.url,
    userAgent: navigator.userAgent,
    headers,
    cookies: await collectCookies([hostOf(stream.url), ...state.hosts]),
    // Exactly what the browser sent to each video server (cookies included). The TV replays it.
    hostHeaders: state.sessions || {},
    startPosition: video && !video.live ? video.time : 0,
    live: !!video?.live,
    // Read the tracks again with their cues: too much to copy on every popup poll.
    subtitles: pickSubtitles(
      (video && (await controlPageVideo(tab.id, video.frameId, "subtitles"))?.tracks) || video?.tracks,
      state.subtitles, stream.kind),
  };
  if (video?.encrypted && state.license) {
    cast.drm = { licenseUrl: state.license.url, headers: state.license.headers };
  }

  cast.mode = mode;
  if (slot !== undefined && slot !== null) cast.slot = slot;
  const result = await tv.play(cast);
  // A queued video waits its turn, so the browser keeps playing.
  if (video && mode !== "queue") await controlPageVideo(tab.id, video.frameId, "pause");
  await rememberCast(stream.url, { tabId: tab.id, frameId: video?.frameId ?? 0, live: cast.live });
  setBadge("TV", "#4338CA", `On TV: ${cast.title}`);
  return { url: stream.url, slot: result.slot };
}

/** Where each video sent to the TV came from (by stream URL), so it can be brought back. */
async function rememberCast(url, source) {
  const { casts = {} } = await chrome.storage.session.get("casts");
  casts[url] = source;
  const keys = Object.keys(casts);
  if (keys.length > 30) delete casts[keys[0]];
  await chrome.storage.session.set({ casts });
}

/**
 * Closes one TV screen (by default the one with sound) and carries on in the browser
 * from the same point.
 */
async function bringBack(slot) {
  const tv = await tvClient();
  const before = await tv.status();
  const target = slot ?? before.audioSlot ?? 0;
  const status = await tv.control("close", undefined, target);
  const screen = (status.screens || []).find((s) => s.slot === target) || status;
  if ((status.screens || []).length <= 1) setBadge("", null, "Send video to TV");
  const { casts = {} } = await chrome.storage.session.get("casts");
  const cast = screen.url && casts[screen.url];
  if (!cast) return screen;
  delete casts[screen.url];
  await chrome.storage.session.set({ casts });
  try {
    const tab = await chrome.tabs.get(cast.tabId);
    if (!cast.live && typeof screen.position === "number") {
      await controlPageVideo(tab.id, cast.frameId, "seek", screen.position);
    }
    await controlPageVideo(tab.id, cast.frameId, "play");
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } catch {
    // The tab was closed; nothing to resume.
  }
  return screen;
}

function setBadge(text, colour, title) {
  chrome.action.setBadgeText({ text });
  if (colour) chrome.action.setBadgeBackgroundColor({ color: colour });
  chrome.action.setTitle({ title });
}

async function reportError(e) {
  setBadge("!", "#FF2D87", `TvStreamer: ${e.message}`);
}

// ---------- Messages from the popup ----------

const handlers = {
  async getState({ tabId }) {
    const s = await settings();
    const state = await tabState(tabId);
    const picked = pickStream(state.streams);
    const video = await probeTab(tabId);
    return {
      paired: !!(s.tvBase && s.token),
      tvBase: s.tvBase,
      tvName: s.tvName,
      video,
      // List and pre-select final addresses: links that only redirect are what the TV can't use.
      streams: state.streams
        .filter((st) => !state.redirects?.[st.url])
        .map((st) => ({ url: st.url, kind: st.kind, label: describe(st) }))
        .reverse(),
      picked: resolveRedirects(video && /^https?:/i.test(video.src) ? video.src : picked?.url || null, state.redirects) || null,
    };
  },
  pair: ({ address, pin }) => pairWithTv(address, pin),
  async forget() {
    await chrome.storage.local.remove(["tvBase", "token", "tvName", "tvId"]);
    return {};
  },
  async send({ tabId, streamUrl, mode, slot }) {
    return sendTab(await chrome.tabs.get(tabId), { streamUrl, mode, slot });
  },
  async status() {
    const tv = await tvClient();
    const status = await tv.status();
    // Browsers paired before TVs had ids learn this one's now, so they can find it if its address changes.
    const { tvId } = await settings();
    if (!tvId) {
      const info = await tv.info().catch(() => null);
      if (info?.id) await chrome.storage.local.set({ tvId: info.id });
    }
    return status;
  },
  async control({ action, value, slot }) {
    const result = await (await tvClient()).control(action, value, slot);
    if (action === "stop" || (action === "close" && (result.screens || []).length <= 1)) {
      setBadge("", null, "Send video to TV");
    }
    return result;
  },
  bringBack: ({ slot }) => bringBack(slot),
};

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const handler = handlers[msg?.type];
  if (!handler) return false;
  handler(msg)
    .then((result) => reply({ ok: true, result }))
    .catch((e) => reply({ ok: false, error: e.message, status: e.status }));
  return true; // reply asynchronously
});

// ---------- Keyboard shortcuts and right-click menu ----------

const MENU = {
  "send-to-tv": { title: "Send video to TV", mode: "replace" },
  "send-to-new-screen": { title: "Send video to a new TV screen", mode: "new" },
  "queue-on-tv": { title: "Add video to TV queue", mode: "queue" },
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    for (const [id, { title }] of Object.entries(MENU)) {
      chrome.contextMenus.create({ id, title, contexts: ["video", "page"] });
    }
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const item = MENU[info.menuItemId];
  if (item && tab) sendTab(tab, { mode: item.mode }).catch(reportError);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  try {
    if (command === "send-to-tv") {
      const target = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
      if (target) await sendTab(target);
    } else if (command === "bring-back") {
      await bringBack();
    }
  } catch (e) {
    reportError(e);
  }
});
