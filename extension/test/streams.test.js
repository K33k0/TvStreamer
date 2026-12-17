import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classify, cookieDomainsFor, cookieMatchesHost, forwardableHeaders, isMediaRequest, pickStream, resolveRedirects, sessionHeaders,
} from "../lib/streams.js";
import { normaliseAddress } from "../lib/tv.js";

test("classifies manifests by URL or content type", () => {
  assert.equal(classify("https://cdn.example.com/a/master.m3u8?token=1"), "hls");
  assert.equal(classify("https://cdn.example.com/play", "application/vnd.apple.mpegurl"), "hls");
  assert.equal(classify("https://cdn.example.com/manifest.mpd"), "dash");
  assert.equal(classify("https://cdn.example.com/x", "application/dash+xml"), "dash");
});

test("ignores segments but keeps direct video files", () => {
  assert.equal(classify("https://cdn.example.com/seg1.ts", "video/mp2t", "xmlhttprequest"), null);
  assert.equal(classify("https://cdn.example.com/chunk.m4s", "video/iso.segment"), null);
  assert.equal(classify("https://cdn.example.com/movie.mp4", "video/mp4", "media"), "file");
  assert.equal(classify("https://cdn.example.com/stream?id=1", "video/mp4", "media"), "file");
  // MSE fetches without a video extension are segments, not files.
  assert.equal(classify("https://cdn.example.com/range?id=1", "video/mp4", "xmlhttprequest"), null);
});

test("picks the master playlist of the most recent video, not the ad before it", () => {
  const streams = [
    { url: "https://ads.example.net/ad.m3u8", kind: "hls", time: 0 },
    { url: "https://cdn.example.com/master.m3u8", kind: "hls", time: 20_000 },
    { url: "https://cdn.example.com/720p.m3u8", kind: "hls", time: 20_500 },
    { url: "https://cdn.example.com/1080p.m3u8", kind: "hls", time: 25_000 },
  ];
  assert.equal(pickStream(streams).url, "https://cdn.example.com/master.m3u8");
});

test("falls back to the latest file when there are no manifests", () => {
  const streams = [
    { url: "https://a.example.com/a.mp4", kind: "file", time: 0 },
    { url: "https://a.example.com/b.mp4", kind: "file", time: 1 },
  ];
  assert.equal(pickStream(streams).url, "https://a.example.com/b.mp4");
  assert.equal(pickStream([]), null);
});

test("forwards useful headers and drops browser-managed ones", () => {
  const headers = forwardableHeaders([
    { name: "Referer", value: "https://site.example/watch" },
    { name: "Origin", value: "https://site.example" },
    { name: "Authorization", value: "Bearer abc" },
    { name: "Cookie", value: "a=b" },
    { name: "Range", value: "bytes=0-" },
    { name: "sec-fetch-mode", value: "cors" },
    { name: "User-Agent", value: "UA" },
  ]);
  assert.deepEqual(headers, {
    Referer: "https://site.example/watch",
    Origin: "https://site.example",
    Authorization: "Bearer abc",
  });
});

test("session headers keep cookies and sec-* but drop per-request ones", () => {
  const headers = sessionHeaders([
    { name: "Cookie", value: "session=abc" },
    { name: "Referer", value: "https://site.example/" },
    { name: "sec-fetch-site", value: "cross-site" },
    { name: "Range", value: "bytes=0-" },
    { name: "Host", value: "cdn.example.com" },
    { name: "User-Agent", value: "UA" },
  ]);
  assert.deepEqual(headers, { Cookie: "session=abc", Referer: "https://site.example/", "sec-fetch-site": "cross-site" });
});

test("follows redirects the browser took, without looping", () => {
  const redirects = {
    "https://site.example/get_video/1.mp4": "https://cdn1.example.net/a.mp4?t=1",
    "https://cdn1.example.net/a.mp4?t=1": "https://cdn2.example.net/a.mp4?t=2",
    "https://loop.example/a": "https://loop.example/b",
    "https://loop.example/b": "https://loop.example/a",
  };
  assert.equal(resolveRedirects("https://site.example/get_video/1.mp4", redirects), "https://cdn2.example.net/a.mp4?t=2");
  assert.equal(resolveRedirects("https://other.example/x.mp4", redirects), "https://other.example/x.mp4");
  assert.equal(resolveRedirects("https://loop.example/a", redirects), "https://loop.example/b");
});

test("cookie domain rules", () => {
  assert.deepEqual(cookieDomainsFor("a.cdn.example.com"), ["a.cdn.example.com", "cdn.example.com", "example.com"]);
  assert.deepEqual(cookieDomainsFor("192.168.1.5"), ["192.168.1.5"]);
  assert.ok(cookieMatchesHost("cdn.example.com", { domain: ".example.com", hostOnly: false }));
  assert.ok(!cookieMatchesHost("cdn.example.com", { domain: "example.com", hostOnly: true }));
  assert.ok(!cookieMatchesHost("notexample.com", { domain: ".example.com", hostOnly: false }));
});

test("recognises stream parts", () => {
  assert.ok(isMediaRequest("https://cdn.example.com/seg.ts"));
  assert.ok(isMediaRequest("https://cdn.example.com/x", "audio/mp4"));
  assert.ok(!isMediaRequest("https://site.example/api/user", "application/json"));
});

test("normalises TV addresses", () => {
  assert.equal(normaliseAddress("192.168.68.101"), "http://192.168.68.101:8765");
  assert.equal(normaliseAddress("192.168.68.101:9000/"), "http://192.168.68.101:9000");
  assert.equal(normaliseAddress("http://tv.local:8765"), "http://tv.local:8765");
  assert.throws(() => normaliseAddress(""));
});
