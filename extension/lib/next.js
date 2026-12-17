// Finding the next episode on a video page. Pure functions: the page script gathers candidate
// links and buttons, and these decide which one (if any) is the next episode.

// Words that say "next episode" on a button or link, in a few languages.
const NEXT_EPISODE = /\bnext[\s_-]*(episode|ep\b|eps\b|chapter|part|video|lesson)|\bplay[\s_-]*next\b|\bup[\s_-]*next\b|\bskip[\s_-]*to[\s_-]*next\b|\bwatch[\s_-]*next\b|n[äa]chste[\s_-]*(folge|episode)|[ée]pisode[\s_-]*suivant|siguiente[\s_-]*episodio|pr[óo]ximo[\s_-]*epis[óo]dio|prossimo[\s_-]*episodio|volgende[\s_-]*aflevering/i;
// "Next" on its own: only counts with other evidence.
const NEXT_WORD = /^\s*(next|suivant|weiter|siguiente|próximo|prossimo|volgende)\s*[›»>→]?\s*$/i;
// Classes and ids that mark a player's next-episode button.
const NEXT_CLASS = /next[\s_-]*(episode|ep\b|video)|(episode|ep)[\s_-]*next|btn[\s_-]*next|next[\s_-]*btn|skip[\s_-]*next/i;
const NOT_NEXT = /\b(prev|previous|back|page|comments?|results?|slide|photo|image|article|post|story|news)\b/i;

/** The URL without its hash and trailing slash, for comparing addresses. */
export function normalise(url) {
  try {
    const u = new URL(url);
    u.hash = "";
    return u.href.replace(/\/$/, "");
  } catch {
    return "";
  }
}

const bump = (digits) => String(Number(digits) + 1).padStart(digits.length, "0");

/**
 * Addresses the next episode would most likely have, from the numbers in this page's address:
 * s01e05 → s01e06, /episode-5 → /episode-6, ?ep=5 → ?ep=6. Each comes with how sure we are.
 */
export function nextEpisodeUrls(pageUrl) {
  let u;
  try { u = new URL(pageUrl); } catch { return []; }
  const out = [];
  const add = (href, weight) => {
    const n = normalise(href);
    if (n && n !== normalise(pageUrl) && !out.some((o) => o.url === n)) out.push({ url: n, weight });
  };
  const path = u.pathname;
  const withPath = (p) => { const v = new URL(u.href); v.pathname = p; return v.href; };

  // s01e05 / 1x05
  for (const re of [/([sS]\d{1,2}[\s._-]?[eE])(\d{1,4})/g, /(\b\d{1,2}x)(\d{2,3})\b/g]) {
    for (const m of path.matchAll(re)) {
      add(withPath(path.slice(0, m.index) + m[1] + bump(m[2]) + path.slice(m.index + m[0].length)), 90);
    }
  }
  // episode-5, ep5, folge/5, chapter_5, part-5
  for (const m of path.matchAll(/((?:episode|episodio|[ée]pisode|ep|folge|chapter|capitulo|part|teil)[\s._/-]?)(\d{1,4})(?!\d)/gi)) {
    add(withPath(path.slice(0, m.index) + m[1] + bump(m[2]) + path.slice(m.index + m[0].length)), 85);
  }
  // ?ep=5, ?episode=5, ?e=5
  for (const [key, value] of u.searchParams) {
    if (/^(ep|episode|e|episodio|folge|chapter|part)$/i.test(key) && /^\d{1,4}$/.test(value)) {
      const v = new URL(u.href);
      v.searchParams.set(key, bump(value));
      add(v.href, 85);
    }
  }
  // The last number in the last part of the path: /show-name-5. Weak on its own (could be an id).
  const last = path.match(/^(.*\D)(\d{1,3})(\D*)$/);
  if (last && !/\d{4,}/.test(last[2])) add(withPath(last[1] + bump(last[2]) + last[3]), 40);
  return out;
}

/**
 * How likely `c` (a link or button the page script found) is the next episode, 0-100+.
 * `c` is { text, aria, title, cls, rel, href, tag }.
 */
export function scoreCandidate(c, pageUrl, guesses = nextEpisodeUrls(pageUrl)) {
  const words = [c.text, c.aria, c.title].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  if (NOT_NEXT.test(words) && !NEXT_EPISODE.test(words)) return 0;
  const href = c.href ? normalise(c.href) : "";
  if (href && href === normalise(pageUrl)) return 0;
  let score = 0;
  if (NEXT_EPISODE.test(words)) score += 100;
  else if (NEXT_CLASS.test(c.cls || "")) score += 70;
  else if ([c.text, c.aria, c.title].some((w) => w && NEXT_WORD.test(w))) score += 35;
  const guess = href && guesses.find((g) => g.url === href);
  if (guess) score += guess.weight;
  if (/\bnext\b/i.test(c.rel || "")) score += 20;
  // Hidden now (a player's end-of-video button) still works when clicked, but trust it a little less.
  if (c.hidden) score -= 10;
  return Math.max(score, 0);
}

/** Picks the next episode from the page's candidates, or null when nothing is convincing. */
export function pickNextEpisode(candidates, pageUrl, minScore = 70) {
  const guesses = nextEpisodeUrls(pageUrl);
  let best = null;
  for (const c of candidates) {
    const score = scoreCandidate(c, pageUrl, guesses);
    if (score >= minScore && (!best || score > best.score)) best = { ...c, score };
  }
  return best;
}

/** A short name for the next episode, for the popup. */
export function describeNext(c) {
  const words = [c.text, c.aria, c.title].map((w) => (w || "").replace(/\s+/g, " ").trim()).find((w) => w.length > 2);
  // "Next episode: S01E06 The Calm" → "S01E06 The Calm"
  const name = (words || "").replace(/^(next[\s_-]*episode|up[\s_-]*next|play[\s_-]*next|watch[\s_-]*next)\s*[:–—-]?\s*/i, "").trim();
  return (name || words || "Next episode").slice(0, 60);
}
