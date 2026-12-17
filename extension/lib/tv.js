// Talks to the TvStreamer app on the TV over the local network.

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

export class TvClient {
  constructor(base, token) {
    this.base = base;
    this.token = token;
  }

  async request(path, body, timeoutMs = 5000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(this.base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (e) {
      throw new Error(`Can't reach the TV at ${this.base}. Is the TvStreamer app installed and the TV on the same network?`);
    } finally {
      clearTimeout(timer);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `TV replied ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  info() { return this.request("/info"); }
  pair(pin) { return this.request("/pair", { pin }); }
  play(cast) { return this.request("/play", cast, 10000); }
  status() { return this.request("/status"); }
  control(action, value) { return this.request("/control", value === undefined ? { action } : { action, value }); }
}
