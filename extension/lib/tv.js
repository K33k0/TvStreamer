// Talks to the TvStreamer app on the TV over the local network. After pairing, every call is
// encrypted (lib/seal.js), so cookies and stream addresses never cross the network in plain text.

import { SEALED_MIME, deriveKey, newKeyPair, open, replyAad, requestAad, seal } from "./seal.js";

export const DEFAULT_PORT = 8765;

/** Turns "192.168.1.20" or "192.168.1.20:8765" or "http://..." into a base URL. */
export function normaliseAddress(input) {
  let a = (input || "").trim().replace(/\/+$/, "");
  if (!a) throw new Error("Enter the TV address shown on the TV");
  if (!/^https?:\/\//i.test(a)) a = "http://" + a;
  const u = new URL(a);
  if (!u.port) u.port = String(DEFAULT_PORT);
  return `${u.protocol}//${u.host}`;
}

/**
 * Checks the address is a TvStreamer TV, swaps the PIN for a token and agrees an encryption key
 * with it, then saves them. (A TV too old for encryption gives no key; calls then go in plain.)
 */
export async function pairWithTv(address, pin) {
  const base = normaliseAddress(address);
  const client = new TvClient(base);
  const info = await client.info();
  if (info.app !== "TvStreamer") throw new Error("That address isn't a TvStreamer TV.");
  const ours = await newKeyPair();
  const { token, key } = await client.request("/pair", { pin: String(pin || "").trim(), key: ours.publicKey });
  const tvKey = key ? await deriveKey(ours.privateKey, key, token) : "";
  await chrome.storage.local.set({ tvBase: base, token, tvKey, tvName: info.name || "TV", tvId: info.id || "" });
  return { tvBase: base, tvName: info.name };
}

/** Thrown when nothing answers at the TV's address (as opposed to the TV answering with an error). */
export class UnreachableError extends Error {
  constructor(base) {
    super(`Can't reach the TV at ${base}. Is the TvStreamer app installed and the TV on the same network?`);
    this.unreachable = true;
  }
}

/** Calls that go in plain text: finding the TV and pairing with it. */
const PLAIN = new Set(["/info", "/pair", "/pair/upgrade"]);

export class TvClient {
  /** `key` is the encryption key agreed at pairing (base64); without one, calls go in plain text. */
  constructor(base, token, key) {
    this.base = base;
    this.token = token;
    this.key = key || "";
  }

  async request(path, body, timeoutMs = 5000) {
    const sealed = this.key && this.token && !PLAIN.has(path);
    const envelope = sealed
      ? await seal(this.key, { ts: Date.now(), body: body ?? {} }, requestAad(this.token, path))
      : null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(this.base + path, {
        method: body === undefined && !sealed ? "GET" : "POST",
        headers: {
          ...(sealed ? { "Content-Type": SEALED_MIME } : body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
        body: sealed ? JSON.stringify(envelope) : body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch {
      throw new UnreachableError(this.base);
    } finally {
      clearTimeout(timer);
    }
    let data = await res.json().catch(() => ({}));
    if (sealed && (res.headers.get("Content-Type") || "").startsWith(SEALED_MIME)) {
      try {
        data = await open(this.key, data, replyAad(this.token, path, envelope.iv));
      } catch {
        throw new Error("The TV's reply couldn't be decrypted. Pair this browser with the TV again.");
      }
    }
    if (!res.ok) {
      const err = new Error(data.error || `TV replied ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  info() { return this.request("/info"); }

  /**
   * For a browser paired before encryption: agrees a key with the TV, using the token. Returns
   * the key, or null if the TV is too old to encrypt.
   */
  async upgrade() {
    if (this.key || !this.token) return this.key || null;
    const ours = await newKeyPair();
    let reply;
    try {
      reply = await this.request("/pair/upgrade", { key: ours.publicKey });
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
    this.key = await deriveKey(ours.privateKey, reply.key, this.token);
    return this.key;
  }

  play(cast) { return this.request("/play", cast, 10000); }
  status() { return this.request("/status"); }
  /** `slot` is the 0-based screen; leave it out for the screen with sound. */
  control(action, value, slot) {
    const body = { action };
    if (value !== undefined && value !== null) body.value = value;
    if (slot !== undefined && slot !== null) body.slot = slot;
    return this.request("/control", body);
  }
}
