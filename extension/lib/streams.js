// Pure helpers for spotting video streams in network traffic. No chrome.* here, so they can be unit-tested.

const HLS_URL = /\.m3u8?(?:[?#]|$)/i;
const DASH_URL = /\.mpd(?:[?#]|$)/i;
const FILE_URL = /\.(?:mp4|m4v|webm|mkv|mov)(?:[?#]|$)/i;
const SEGMENT_URL = /\.(?:ts|m4s|aac|vtt|webvtt|key)(?:[?#]|$)/i;
const LICENSE_URL = /widevine|license|\/drm\b|wvproxy|getlicen[cs]e/i;

/** Classifies a request as "hls", "dash", "file" or null. */
export function classify(url, contentType = "", requestType = "") {
  const ct = contentType.toLowerCase();
  if (HLS_URL.test(url) || ct.includes("mpegurl")) return "hls";
  if (DASH_URL.test(url) || ct.includes("dash+xml")) return "dash";
  if (SEGMENT_URL.test(url) || ct.includes("mp2t") || ct.includes("iso.segment")) return null;
  // A <video src> load shows up as a "media" request; other video fetches are usually MSE segments.
  if (requestType === "media" && (ct.startsWith("video/") || FILE_URL.test(url))) return "file";
  if (FILE_URL.test(url) && ct.startsWith("video/")) return "file";
  return null;
}

/** True for any part of a stream (playlists, segments, files): their hosts may need cookies. */
export function isMediaRequest(url, contentType = "") {
  const ct = contentType.toLowerCase();
  return SEGMENT_URL.test(url) || HLS_URL.test(url) || DASH_URL.test(url) ||
    ct.startsWith("video/") || ct.startsWith("audio/") || ct.includes("mpegurl") || ct.includes("dash+xml");
}

/** Whether a browser cookie would be sent to this host. */
export function cookieMatchesHost(host, cookie) {
  const domain = (cookie.domain || "").toLowerCase().replace(/^\./, "");
  if (!domain) return false;
  if (cookie.hostOnly) return host === domain;
  return host === domain || host.endsWith("." + domain);
}

export function looksLikeLicense(url, method) {
  return method === "POST" && LICENSE_URL.test(url);
}

const DROP_HEADERS = new Set([
  "cookie", "host", "range", "content-length", "content-type", "connection", "accept-encoding",
  "if-none-match", "if-modified-since", "if-range", "priority", "pragma", "cache-control",
  "upgrade-insecure-requests", "user-agent",
]);

/** Keeps the request headers the TV should resend (Referer, Origin, auth tokens...). */
export function forwardableHeaders(requestHeaders = []) {
  const out = {};
  for (const { name, value } of requestHeaders) {
    const lower = name.toLowerCase();
    if (value === undefined || DROP_HEADERS.has(lower) || lower.startsWith("sec-")) continue;
    out[name] = value;
  }
  return out;
}

// Headers the TV's HTTP stack sets itself, or that only make sense for one request.
const NOT_SESSION = new Set([
  "host", "range", "content-length", "content-type", "connection", "accept-encoding", "user-agent",
  "if-none-match", "if-modified-since", "if-range", "priority", "pragma", "cache-control",
]);

/**
 * The browser's whole session for one server: every header it sent, including the Cookie
 * header exactly as sent and the sec-* headers some CDNs check.
 */
export function sessionHeaders(requestHeaders = []) {
  const out = {};
  for (const { name, value } of requestHeaders) {
    if (value === undefined || NOT_SESSION.has(name.toLowerCase())) continue;
    out[name] = value;
  }
  return out;
}

/**
 * Follows redirects the browser already took (from -> to), so the TV can go straight to the
 * final address. Useful when the first hop is behind a bot check the TV can't pass.
 */
export function resolveRedirects(url, redirects = {}, maxHops = 5) {
  let current = url;
  for (let i = 0; i < maxHops && redirects[current] && redirects[current] !== url; i++) current = redirects[current];
  return current;
}

/**
 * Picks the stream most likely to be the main video.
 * Players load a master playlist and then its variants from the same host, so take the most
 * recent manifest and walk back to the first manifest from that host loaded just before it.
 * Ads normally come from other hosts and play first, so they lose to the later main video.
 */
export function pickStream(streams) {
  if (!streams.length) return null;
  const manifests = streams.filter((s) => s.kind === "hls" || s.kind === "dash");
  if (!manifests.length) return streams[streams.length - 1];
  let pick = manifests[manifests.length - 1];
  for (let i = manifests.length - 2; i >= 0; i--) {
    const earlier = manifests[i];
    if (earlier.kind === pick.kind && hostOf(earlier.url) === hostOf(pick.url) && pick.time - earlier.time < 30_000) {
      pick = earlier;
    } else {
      break;
    }
  }
  return pick;
}

export function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/** A short label for the stream picker, e.g. "HLS · cdn.example.com · master.m3u8". */
export function describe(stream) {
  let file = "";
  try {
    const u = new URL(stream.url);
    file = u.pathname.split("/").filter(Boolean).pop() || u.pathname;
  } catch {
    file = stream.url;
  }
  if (file.length > 40) file = file.slice(0, 37) + "…";
  return `${stream.kind.toUpperCase()} · ${hostOf(stream.url)} · ${file}`;
}

/** The domains (host and its parents) whose cookies might be sent to this host. */
export function cookieDomainsFor(host) {
  const parts = host.split(".");
  if (parts.length <= 2 || /^\d+(\.\d+){3}$/.test(host)) return [host];
  const out = [];
  for (let i = 0; i <= parts.length - 2; i++) out.push(parts.slice(i).join("."));
  return out;
}

// ---------- Subtitles ----------

const SUBTITLE_TYPES = [
  [/\.(?:vtt|webvtt)(?:[?#]|$)/i, "text/vtt", "text/vtt"],
  [/\.srt(?:[?#]|$)/i, "application/x-subrip", "subrip"],
  [/\.(?:ttml|dfxp)(?:[?#]|$)/i, "application/ttml+xml", "ttml"],
];
const MAX_INLINE_SUBTITLE = 400 * 1024;
const MAX_SUBTITLES = 6;

/** The subtitle format of a file the page loaded ("text/vtt", ...), or null if it isn't one. */
export function subtitleType(url, contentType = "") {
  const ct = contentType.toLowerCase();
  for (const [re, mime, ctPart] of SUBTITLE_TYPES) if (ct.includes(ctPart) || (!ct.startsWith("video/") && re.test(url))) return mime;
  return null;
}

/** A guess at the language from a file name such as "movie.en.vtt" or "subs_eng.srt". */
export function languageFromUrl(url) {
  const name = (url.split(/[?#]/)[0].split("/").pop() || "").toLowerCase();
  const m = /(?:^|[._-])([a-z]{2,3}(?:-[a-z]{2})?)\.(?:vtt|webvtt|srt|ttml|dfxp)$/.exec(name);
  return m ? m[1] : "";
}

function vttTime(seconds) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`;
}

/** Turns cues read from a page's text track ([{start, end, text}]) into a WebVTT file. */
export function toWebVtt(cues) {
  const body = cues
    .filter((c) => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start && c.text)
    .map((c) => `${vttTime(c.start)} --> ${vttTime(c.end)}\n${String(c.text).replace(/\r/g, "").replace(/\n{2,}/g, "\n")}`)
    .join("\n\n");
  return `WEBVTT\n\n${body}\n`;
}

/**
 * The subtitle tracks to send with a video, as [{url | data, mimeType, language, label, default}].
 * Tracks on the page's <video> come first: by address when it's a real file, else as the cues the
 * page loaded. Subtitle files seen on the network are added for plain video files only: HLS and
 * DASH carry their own subtitle tracks, which the TV finds in the stream itself.
 */
export function pickSubtitles(pageTracks = [], networkSubtitles = [], streamKind = "") {
  const out = [];
  const seen = new Set();
  for (const t of pageTracks) {
    const common = { language: t.language || "", label: t.label || t.language || "Subtitles", default: !!t.showing };
    if (t.src && /^https?:/i.test(t.src)) {
      if (seen.has(t.src)) continue;
      seen.add(t.src);
      out.push({ url: t.src, mimeType: subtitleType(t.src) || "text/vtt", ...common });
    } else if (t.cues?.length) {
      const data = toWebVtt(t.cues);
      if (data.length <= MAX_INLINE_SUBTITLE) out.push({ data, mimeType: "text/vtt", ...common });
    }
  }
  if (streamKind !== "hls" && streamKind !== "dash") {
    for (const s of networkSubtitles) {
      if (seen.has(s.url)) continue;
      seen.add(s.url);
      const language = languageFromUrl(s.url);
      const name = decodeURIComponent(s.url.split(/[?#]/)[0].split("/").pop() || "Subtitles");
      out.push({ url: s.url, mimeType: s.mimeType, language, label: language || name, default: false });
    }
  }
  return out.slice(0, MAX_SUBTITLES);
}
