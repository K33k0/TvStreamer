// Finds TvStreamer TVs on the local network by asking each address in likely home subnets for
// /info. Browsers can't see their own IP address or use mDNS, so this checks the subnet the TV
// was last seen on first, then whichever of the ranges home routers usually hand out has a
// router answering.

import { DEFAULT_PORT } from "./tv.js";

/** Common home-router subnets, most likely first. */
export const COMMON_SUBNETS = [
  "192.168.1", "192.168.0", "192.168.68", "192.168.86", "192.168.4", "192.168.2",
  "192.168.50", "192.168.178", "192.168.8", "192.168.10", "192.168.100", "10.0.0", "10.0.1", "10.1.1",
];

/** "http://192.168.68.101:8765" or "192.168.68.101" -> "192.168.68"; null for anything else. */
export function subnetOf(address) {
  const m = /(?:^|\/\/)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::\d+)?(?:\/|$)/.exec(String(address || "").trim());
  if (!m) return null;
  const parts = m.slice(1, 4).map(Number);
  return parts.every((p) => p >= 0 && p <= 255) ? parts.join(".") : null;
}

/** The subnets to search, known ones first, without repeats. */
export function candidateSubnets(knownAddresses = [], { common = COMMON_SUBNETS } = {}) {
  const out = [];
  for (const s of [...knownAddresses.map(subnetOf), ...common]) {
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/**
 * True if a router answers at the subnet's usual addresses (.1 or .254) in time. An address that
 * refuses the connection counts too: something is there. On a subnet that isn't this network
 * nothing answers, and every address there would hang until it timed out, so searching it would
 * tie up the browser's connections and slow the whole search.
 */
export function routerAnswers(subnet, { timeoutMs = 1500, fetchImpl = fetch } = {}) {
  const ctrl = new AbortController();
  return new Promise((resolve) => {
    const timer = setTimeout(() => { ctrl.abort(); resolve(false); }, timeoutMs);
    const yes = () => { clearTimeout(timer); ctrl.abort(); resolve(true); };
    for (const host of [`${subnet}.1`, `${subnet}.254`]) {
      fetchImpl(`http://${host}/`, { mode: "no-cors", cache: "no-store", signal: ctrl.signal })
        // A failure before the time limit means the host refused the connection: it exists.
        .then(yes, () => { if (!ctrl.signal.aborted) yes(); });
    }
  });
}

/**
 * The subnets worth searching: those of known addresses, then the common ones a router answers on.
 */
export async function subnetsToSearch(knownAddresses = [], { common = COMMON_SUBNETS, ...options } = {}) {
  const known = candidateSubnets(knownAddresses, { common: [] });
  const others = common.filter((s) => !known.includes(s));
  const live = await Promise.all(others.map(async (s) => ((await routerAnswers(s, options)) ? s : null)));
  return [...known, ...live.filter(Boolean)];
}

/** Every host address in the subnets, in search order. A known address goes first. */
export function candidateHosts(subnets, firstHost) {
  const hosts = [];
  const first = subnetOf(firstHost) && /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/.exec(firstHost)?.[1];
  if (first) hosts.push(first);
  for (const subnet of subnets) {
    for (let i = 1; i < 255; i++) {
      const h = `${subnet}.${i}`;
      if (h !== first) hosts.push(h);
    }
  }
  return hosts;
}

/** Asks one address whether it's a TvStreamer TV. Resolves to its /info plus base URL, or null. */
export async function probe(host, { port = DEFAULT_PORT, timeoutMs = 700, fetchImpl = fetch } = {}) {
  const base = `http://${host}:${port}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${base}/info`, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return null;
    const info = await res.json();
    return info?.app === "TvStreamer" ? { ...info, base } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Searches the subnets for TVs. `onFound` is called for each one as it turns up. Stops early
 * when `stopWhen(tv)` returns true (e.g. the TV with a given id was found) or `signal` aborts.
 * Resolves to every TV found.
 */
export async function scan(subnets, { firstHost, concurrency = 48, onFound, stopWhen, signal, ...probeOptions } = {}) {
  const hosts = candidateHosts(subnets, firstHost);
  const found = [];
  let next = 0;
  let stop = false;
  const worker = async () => {
    while (!stop && !signal?.aborted && next < hosts.length) {
      const tv = await probe(hosts[next++], probeOptions);
      if (!tv || stop) continue;
      found.push(tv);
      onFound?.(tv);
      if (stopWhen?.(tv)) stop = true;
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, hosts.length) }, worker));
  return found;
}
