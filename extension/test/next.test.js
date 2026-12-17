import { test } from "node:test";
import assert from "node:assert/strict";
import { describeNext, nextEpisodeUrls, pickNextEpisode, scoreCandidate } from "../lib/next.js";

const urls = (page) => nextEpisodeUrls(page).map((g) => g.url);

test("guesses the next episode's address from the numbers in this one", () => {
  assert.ok(urls("https://tv.example/show/s01e05").includes("https://tv.example/show/s01e06"));
  assert.ok(urls("https://tv.example/show/S02E09/").includes("https://tv.example/show/S02E10"));
  assert.ok(urls("https://tv.example/watch/my-show-episode-9").includes("https://tv.example/watch/my-show-episode-10"));
  assert.ok(urls("https://tv.example/folge/007").includes("https://tv.example/folge/008"));
  assert.ok(urls("https://tv.example/watch?id=abc&ep=3").includes("https://tv.example/watch?id=abc&ep=4"));
  assert.ok(urls("https://tv.example/show/the-show-1x04").includes("https://tv.example/show/the-show-1x05"));
  // Long numbers are ids, not episodes.
  assert.deepEqual(urls("https://tv.example/watch/123456"), []);
  assert.deepEqual(urls("not a url"), []);
});

test("a 'Next episode' button wins, in any of several languages", () => {
  const page = "https://tv.example/show/s01e05";
  for (const text of ["Next Episode", "Play next", "Nächste Folge", "Épisode suivant", "Siguiente episodio"]) {
    assert.ok(scoreCandidate({ text }, page) >= 100, text);
  }
  assert.ok(scoreCandidate({ aria: "Next episode", tag: "button" }, page) >= 100);
  assert.ok(scoreCandidate({ text: "", cls: "vjs-next-episode-button" }, page) >= 70);
});

test("ignores pagination, previous links and this page", () => {
  const page = "https://tv.example/show/s01e05";
  assert.equal(scoreCandidate({ text: "Next page", href: "https://tv.example/show/s01e05?page=2" }, page), 0);
  assert.equal(scoreCandidate({ text: "Previous episode", href: "https://tv.example/show/s01e04" }, page) < 70, true);
  assert.equal(scoreCandidate({ text: "Next comments" }, page), 0);
  assert.equal(scoreCandidate({ text: "Next episode", href: "https://tv.example/show/s01e05#top" }, page), 0);
});

test("a plain 'Next' counts only when it links to the next number", () => {
  const page = "https://tv.example/show/episode-5";
  const links = [
    { text: "Next", href: "https://tv.example/blog/2" },
    { text: "Episode 4", href: "https://tv.example/show/episode-4" },
    { text: "Next", href: "https://tv.example/show/episode-6" },
  ];
  const best = pickNextEpisode(links, page);
  assert.equal(best.href, "https://tv.example/show/episode-6");
  assert.equal(pickNextEpisode([links[0]], page), null);
});

test("a link to the next number is enough on its own, a guessed id is not", () => {
  assert.equal(pickNextEpisode([{ text: "Episode 6", href: "https://tv.example/show/s01e06" }], "https://tv.example/show/s01e05").text, "Episode 6");
  assert.equal(pickNextEpisode([{ text: "Cats", href: "https://tv.example/v/clip-13" }], "https://tv.example/v/clip-12"), null);
});

test("names the next episode for the popup", () => {
  assert.equal(describeNext({ text: "  Episode 6:\n The Return " }), "Episode 6: The Return");
  assert.equal(describeNext({ text: "", aria: "Next episode" }), "Next episode");
  assert.equal(describeNext({}), "Next episode");
  assert.equal(describeNext({ text: "Next episode: S01E06 The Calm" }), "S01E06 The Calm");
  assert.equal(describeNext({ text: "Up next – Episode 7" }), "Episode 7");
});
