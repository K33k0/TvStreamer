import { test } from "node:test";
import assert from "node:assert/strict";
import { languageFromUrl, pickSubtitles, subtitleType, toWebVtt } from "../lib/streams.js";

test("recognises subtitle files by name or content type", () => {
  assert.equal(subtitleType("https://cdn.example.com/subs/film.en.vtt"), "text/vtt");
  assert.equal(subtitleType("https://cdn.example.com/a.srt?sig=1"), "application/x-subrip");
  assert.equal(subtitleType("https://cdn.example.com/captions", "text/vtt; charset=utf-8"), "text/vtt");
  assert.equal(subtitleType("https://cdn.example.com/c.dfxp"), "application/ttml+xml");
  assert.equal(subtitleType("https://cdn.example.com/video.mp4"), null);
});

test("guesses the language from the file name", () => {
  assert.equal(languageFromUrl("https://x.example/film.en.vtt"), "en");
  assert.equal(languageFromUrl("https://x.example/subs_eng.srt?x=1"), "eng");
  assert.equal(languageFromUrl("https://x.example/pt-br.vtt"), "pt-br");
  assert.equal(languageFromUrl("https://x.example/captions.vtt"), "");
  assert.equal(languageFromUrl("https://x.example/film_pt-br.vtt"), "pt-br");
});

test("writes page cues as WebVTT", () => {
  const vtt = toWebVtt([
    { start: 1.5, end: 3, text: "Hello" },
    { start: 3661.25, end: 3662, text: "Line one\nLine two" },
    { start: 5, end: 4, text: "backwards: dropped" },
  ]);
  assert.equal(vtt, "WEBVTT\n\n00:00:01.500 --> 00:00:03.000\nHello\n\n01:01:01.250 --> 01:01:02.000\nLine one\nLine two\n");
});

test("picks page tracks first, and network files only for plain video files", () => {
  const page = [
    { src: "https://x.example/en.vtt", language: "en", label: "English", showing: true },
    { src: "", language: "fr", label: "Français", cues: [{ start: 0, end: 1, text: "Salut" }] },
    { src: "blob:https://x.example/1", language: "de", label: "Deutsch", cues: [] },
  ];
  const network = [
    { url: "https://x.example/en.vtt", mimeType: "text/vtt" },
    { url: "https://x.example/film.es.srt", mimeType: "application/x-subrip" },
  ];
  const file = pickSubtitles(page, network, "file");
  assert.deepEqual(file.map((s) => [s.url || "inline", s.language, s.default]), [
    ["https://x.example/en.vtt", "en", true],
    ["inline", "fr", false],
    ["https://x.example/film.es.srt", "es", false],
  ]);
  assert.match(file[1].data, /^WEBVTT/);
  assert.equal(pickSubtitles(page, network, "hls").length, 2);
});
