import { test } from "node:test";
import assert from "node:assert/strict";
import { SEALED_MIME, deriveKey, hkdf, newKeyPair, open, replyAad, requestAad, seal, unb64 } from "../lib/seal.js";
import { TvClient } from "../lib/tv.js";

test("both sides of a pairing get the same key", async () => {
  const a = await newKeyPair();
  const b = await newKeyPair();
  assert.equal(unb64(a.publicKey).length, 97); // uncompressed P-384 point, as the TV expects
  assert.equal(await deriveKey(a.privateKey, b.publicKey, "tok"), await deriveKey(b.privateKey, a.publicKey, "tok"));
  assert.notEqual(await deriveKey(a.privateKey, b.publicKey, "tok"), await deriveKey(a.privateKey, b.publicKey, "other"));
});

test("matches the vector the TV's unit test opens", async () => {
  const key = await hkdf(Uint8Array.from({ length: 32 }, (_, i) => i), "tok-123");
  assert.equal(key, "WI5sGQMcQ9chubglRn0OOrcl3RFk2UunYzYWJsRDrg8=");
  const iv = Uint8Array.from({ length: 12 }, (_, i) => 100 + i);
  const s = await seal(key, { ts: 1700000000000, body: { action: "toggle", note: "café ✓" } }, "tok-123\n/control", iv);
  assert.equal(s.data, "CZWPszd9hyGxGsKGCcCphifTMVKb+SWeA746Z4tldyI+mhs6hKRWjn4z9/Hg2bvfjqoZzUnZeCvpUb9Ui5njh0Za3hVwSdWZS/SZoHZ77D2NCA==");
});

test("a sealed message opens only for its endpoint and key, unchanged", async () => {
  const key = await hkdf(new Uint8Array(32), "t");
  const s = await seal(key, { a: 1 }, requestAad("t", "/control"));
  assert.deepEqual(await open(key, s, requestAad("t", "/control")), { a: 1 });
  await assert.rejects(open(key, s, requestAad("t", "/play")));
  await assert.rejects(open(await hkdf(new Uint8Array(32), "u"), s, requestAad("t", "/control")));
  const bytes = unb64(s.data);
  bytes[3] ^= 1;
  await assert.rejects(open(key, { iv: s.iv, data: btoa(String.fromCharCode(...bytes)) }, requestAad("t", "/control")));
});

test("the client sends nothing readable and reads the TV's sealed reply", async () => {
  const key = await hkdf(new Uint8Array(32).fill(9), "tok");
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url, init });
    const path = new URL(url).pathname;
    const envelope = JSON.parse(init.body);
    const message = await open(key, envelope, requestAad("tok", path)); // what the TV does
    const reply = await seal(key, { ok: true, slot: 2, echo: message.body.cookies[0].value }, replyAad("tok", path, envelope.iv));
    return new Response(JSON.stringify(reply), { status: 200, headers: { "Content-Type": SEALED_MIME } });
  };
  const tv = new TvClient("http://tv.local:8765", "tok", key);
  const result = await tv.play({ url: "https://cdn.example/secret.m3u8", cookies: [{ name: "session", value: "s3cr3t-cookie" }] });
  assert.deepEqual(result, { ok: true, slot: 2, echo: "s3cr3t-cookie" });
  const { init } = sent[0];
  assert.equal(init.method, "POST");
  assert.equal(init.headers["Content-Type"], SEALED_MIME);
  assert.ok(!init.body.includes("s3cr3t") && !init.body.includes("cdn.example"), "nothing readable on the wire");

  // Status is sealed too (a POST, not a plain GET).
  await tv.status().catch(() => {});
  assert.equal(sent[1].init.method, "POST");
  assert.equal(sent[1].init.headers["Content-Type"], SEALED_MIME);
});

test("a reply that doesn't decrypt is an error, not data", async () => {
  const key = await hkdf(new Uint8Array(32).fill(1), "tok");
  globalThis.fetch = async () => new Response(JSON.stringify(await seal(await hkdf(new Uint8Array(32).fill(2), "tok"), { ok: true }, "x")),
    { status: 200, headers: { "Content-Type": SEALED_MIME } });
  await assert.rejects(new TvClient("http://tv.local:8765", "tok", key).status(), /couldn't be decrypted/);
});

test("without a key (a TV too old to encrypt) calls go as before", async () => {
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push(init); return new Response("{}", { status: 200 }); };
  await new TvClient("http://tv.local:8765", "tok").status();
  assert.equal(sent[0].method, "GET");
});
