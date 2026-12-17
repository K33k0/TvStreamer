import { test } from "node:test";
import assert from "node:assert/strict";
import { candidateHosts, candidateSubnets, probe, scan, subnetOf, subnetsToSearch } from "../lib/discover.js";

test("subnetOf reads the first three parts of an IPv4 address", () => {
  assert.equal(subnetOf("http://192.168.68.101:8765"), "192.168.68");
  assert.equal(subnetOf("10.0.0.7"), "10.0.0");
  assert.equal(subnetOf("192.168.1.20:8765"), "192.168.1");
  assert.equal(subnetOf("tv.local"), null);
  assert.equal(subnetOf(""), null);
  assert.equal(subnetOf("300.1.1.1"), null);
});

test("candidateSubnets puts known subnets first without repeats", () => {
  const subnets = candidateSubnets(["http://192.168.68.101:8765", "192.168.68.5"], { common: ["192.168.1", "192.168.68"] });
  assert.deepEqual(subnets, ["192.168.68", "192.168.1"]);
});

test("candidateHosts checks the last known address first, then every host", () => {
  const hosts = candidateHosts(["192.168.68"], "http://192.168.68.101:8765");
  assert.equal(hosts[0], "192.168.68.101");
  assert.equal(hosts.length, 254);
  assert.equal(hosts.filter((h) => h === "192.168.68.101").length, 1);
});

const fakeNetwork = (tvs) => async (url, { signal } = {}) => {
  const host = new URL(url).hostname;
  const info = tvs[host];
  if (!info) {
    // Like a real dead address: hang until aborted.
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
  }
  return new Response(JSON.stringify(info), { status: 200 });
};

test("probe recognises a TvStreamer TV and ignores other servers", async () => {
  const fetchImpl = fakeNetwork({
    "192.168.1.5": { app: "TvStreamer", name: "Lounge", id: "a" },
    "192.168.1.6": { app: "Something else" },
  });
  assert.deepEqual(await probe("192.168.1.5", { fetchImpl, timeoutMs: 50 }), { app: "TvStreamer", name: "Lounge", id: "a", base: "http://192.168.1.5:8765" });
  assert.equal(await probe("192.168.1.6", { fetchImpl, timeoutMs: 50 }), null);
  assert.equal(await probe("192.168.1.7", { fetchImpl, timeoutMs: 50 }), null);
});

test("scan finds every TV, and stops early once the wanted one turns up", async () => {
  const fetchImpl = fakeNetwork({
    "192.168.1.5": { app: "TvStreamer", id: "a" },
    "192.168.1.200": { app: "TvStreamer", id: "b" },
  });
  const all = await scan(["192.168.1"], { fetchImpl, timeoutMs: 20, concurrency: 64 });
  assert.deepEqual(all.map((t) => t.id).sort(), ["a", "b"]);

  const seen = [];
  const early = await scan(["192.168.1", "10.0.0"], {
    fetchImpl, timeoutMs: 20, concurrency: 8, firstHost: "192.168.1.5",
    onFound: (tv) => seen.push(tv.id), stopWhen: (tv) => tv.id === "a",
  });
  assert.deepEqual(early.map((t) => t.id), ["a"]);
  assert.deepEqual(seen, ["a"]);
});

test("subnetsToSearch keeps known subnets and adds only those where a router answers", async () => {
  const fetchImpl = (url, { signal }) => {
    const host = new URL(url).hostname;
    if (host === "192.168.1.1") return Promise.resolve(new Response(""));
    if (host === "10.0.0.254") return Promise.reject(new TypeError("refused")); // refused quickly: it exists
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
  };
  const subnets = await subnetsToSearch(["http://192.168.68.101:8765"], {
    common: ["192.168.0", "192.168.1", "192.168.68", "10.0.0"], fetchImpl, timeoutMs: 50,
  });
  assert.deepEqual(subnets, ["192.168.68", "192.168.1", "10.0.0"]);
});
