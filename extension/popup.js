import { pairWithTv } from "./lib/tv.js";
import { scan, subnetsToSearch } from "./lib/discover.js";
import { classify, describe } from "./lib/streams.js";

const $ = (id) => document.getElementById(id);
let tab;
let pollTimer;
let messageTimer;
let pageState = null;   // what getState found on this tab
let tvScreens = [];     // last status from the TV
let target = null;      // chosen "Send to": a slot number, or "new"
let maxScreens = 4;
let tvLayout = "split"; // "split" or "pip" (corner), as the TV reports it
let tvAudioSlot = 0;

async function call(type, data = {}, timeoutMs = 15000) {
  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("The extension didn't respond. Try reloading it on the extensions page.")), timeoutMs));
  const res = await Promise.race([chrome.runtime.sendMessage({ type, ...data }), timeout]);
  if (!res?.ok) {
    const err = new Error(res?.error || "Something went wrong");
    err.status = res?.status;
    throw err;
  }
  return res.result;
}

/** Shows a message under the header. Confirmations fade after a few seconds; errors stay. */
function say(text, isError = false) {
  clearTimeout(messageTimer);
  $("message").textContent = text || "";
  $("message").hidden = !text;
  $("message").classList.toggle("error", isError);
  if (text && !isError) messageTimer = setTimeout(() => say(""), 4000);
}

function fmt(seconds) {
  if (typeof seconds !== "number" || !isFinite(seconds)) return "--:--";
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  const m = Math.floor(seconds / 60) % 60;
  const h = Math.floor(seconds / 3600);
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

// ---------- Small DOM helpers ----------

const ICONS = {
  play: "M8 5v14l11-7z",
  pause: "M6 5h4v14H6zM14 5h4v14h-4z",
  back10: "M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z",
  fwd30: "M12 5V1l5 5-5 5V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z",
  next: "M6 6l8.5 6L6 18zM16 6h2v12h-2z",
  cc: "M19 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm-8 7H9.5v-.5h-2v3h2V13H11v1a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1zm7 0h-1.5v-.5h-2v3h2V13H18v1a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1z",
  close: "M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z",
  sound: "M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z",
  muted: "M3 9v6h4l5 5V4L7 9zm13.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4z",
  laptop: "M4 5h16v10H4zm-2 12h20v2H2z",
  tv: "M3 5h18v12H3zm2 2v8h14V7zm3 12h8v2H8z",
};

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

/**
 * A tiny picture of the TV's layout with one screen marked, matching how the TV arranges them.
 * In the corner layout, screen `big` fills the TV and the rest are insets down the right side.
 */
function layoutIcon(count, index, isNew = false, { corner = tvLayout === "pip", big = tvAudioSlot } = {}) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 26 16");
  svg.setAttribute("class", "layout");
  svg.setAttribute("aria-hidden", "true");
  let cells;
  if (corner && count > 1) {
    const main = Math.min(big, count - 1);
    let k = 0;
    cells = Array.from({ length: count }, (_, i) => (i === main ? [1, 1, 24, 14] : [16.5, 10.5 - 4.6 * k++, 7.5, 4]));
    // Draw the big one first so the insets sit on top of it.
    const order = [main, ...cells.keys()].filter((i, n, all) => all.indexOf(i) === n);
    order.forEach((i) => svg.append(cell(cells[i], i, i !== main)));
    return svg;
  }
  cells = count <= 1 ? [[1, 1, 24, 14]]
    : count === 2 ? [[1, 1, 11.5, 14], [13.5, 1, 11.5, 14]]
    : [[1, 1, 11.5, 6.5], [13.5, 1, 11.5, 6.5], [1, 8.5, 11.5, 6.5], [13.5, 8.5, 11.5, 6.5]].slice(0, count);
  cells.forEach((c, i) => svg.append(cell(c, i, false)));
  return svg;

  function cell([x, y, w, h], i, inset) {
    const r = document.createElementNS(ns, "rect");
    Object.entries({ x, y, width: w, height: h, rx: inset ? 1 : 1.5 }).forEach(([k, v]) => r.setAttribute(k, v));
    r.setAttribute("class", [inset && "inset", i === index && (isNew ? "new" : "me")].filter(Boolean).join(" "));
    return r;
  }
}

/** Makes an element: el("div", { className: "x", dataset: { slot: 1 } }, child, "text"). */
function el(tag, { dataset, attrs, ...props } = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  if (dataset) Object.assign(node.dataset, dataset);
  if (attrs) Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

function iconButton(name, label, onclick, className = "icon") {
  return el("button", { className, title: label, attrs: { "aria-label": label }, onclick: (ev) => run(ev.currentTarget, onclick) }, icon(name));
}

async function run(button, work, busyText) {
  if (button) button.disabled = true;
  if (busyText) say(busyText);
  try {
    await work();
  } catch (e) {
    say(e.message, true);
  } finally {
    if (button) button.disabled = false;
  }
}

// ---------- Views ----------

/** Shows the pairing form or the main view straight from storage, without waiting on the page. */
async function showView() {
  const s = await chrome.storage.local.get({ tvBase: "", token: "", tvName: "", lastAddress: "" });
  const paired = !!(s.tvBase && s.token);
  $("pair-view").hidden = paired;
  $("main-view").hidden = !paired;
  $("tv-menu").hidden = !paired;
  if (!paired) {
    clearInterval(pollTimer);
    findTvs(s.lastAddress);
    return false;
  }
  scanAbort?.abort();
  scanAbort = null;
  $("tv-name").textContent = s.tvName || "TV";
  $("tv-address").textContent = `Connected to ${s.tvBase.replace(/^https?:\/\//, "")}`;
  return true;
}

async function render() {
  if (!(await showView())) return;
  startPolling();
  $("page-title").textContent = tab?.title || "This tab";
  if (!tab) {
    showPage(null);
    return;
  }
  await checkPage();
}

let recheckTimer;

/** Looks at the tab again, and keeps looking every 2 s until there's something to send. */
async function checkPage() {
  clearTimeout(recheckTimer);
  try {
    pageState = await call("getState", { tabId: tab.id });
  } catch (e) {
    pageState = null;
    say(e.message, true);
    return;
  }
  showPage(pageState);
  if ($("send").disabled) recheckTimer = setTimeout(checkPage, 2000);
}

/** The "This tab" card: what was found and which stream will be sent. */
function showPage(state) {
  const hint = $("video-hint");
  hint.classList.remove("warn");
  if (!state) {
    hint.textContent = tab ? "Couldn't look at this page." : "No tab to send from.";
    $("send").disabled = $("queue").disabled = true;
    $("stream-picker").hidden = true;
    return;
  }

  // The page's own <video src> may not be among the streams seen on the network; offer it first.
  const choices = [...state.streams];
  if (state.picked && !choices.some((s) => s.url === state.picked)) {
    choices.unshift({ url: state.picked, label: `Page video · ${describe({ url: state.picked, kind: classify(state.picked) || "file" })}` });
  }
  const chosen = state.picked || choices[0]?.url || "";
  $("streams").replaceChildren(...choices.map((s, i) => el("label", { title: s.url },
    el("input", { type: "radio", name: "stream", value: s.url, checked: s.url === chosen }),
    el("span", { textContent: i === 0 && s.url === chosen ? `${s.label} (best guess)` : s.label }))));
  $("stream-count").textContent = choices.length > 1 ? `${choices.length} found` : "";
  $("stream-picker").hidden = choices.length < 2;

  const others = state.others || [];
  const queueTabs = $("queue-tabs");
  queueTabs.hidden = !others.length;
  queueTabs.textContent = `Queue ${others.length === 1 ? "the other video tab" : `the other ${others.length} video tabs`} too`;
  queueTabs.title = others.map((o) => o.title).join("\n");

  const canSend = !!chosen;
  $("send").disabled = $("queue").disabled = !canSend;
  if (state.video && canSend) {
    hint.textContent = state.video.live ? "Live video found." : `Video found · at ${fmt(state.video.time)}`;
  } else if (state.video) {
    hint.textContent = "Play the video for a few seconds so its stream can be found. This updates by itself.";
    hint.classList.add("warn");
  } else if (canSend) {
    hint.textContent = "Stream found on this page.";
  } else {
    hint.textContent = "No video here yet. Start playing one and it will show up here.";
    hint.classList.add("warn");
  }
  if (state.video?.encrypted) {
    hint.textContent += " It uses DRM, so the TV may not be allowed to play it.";
    hint.classList.add("warn");
  }
}

function chosenStream() {
  if ($("stream-picker").hidden) return undefined;
  return document.querySelector('input[name="stream"]:checked')?.value || undefined;
}

// ---------- The TV ----------

let updateShown = "";

function startPolling() {
  clearInterval(pollTimer);
  let reachable = null;
  const poll = async () => {
    try {
      const st = await call("status");
      if (reachable === false) say("Connected to the TV again.");
      reachable = true;
      $("tv-dot").className = "dot on";
      $("tv-chip").title = "Connected";
      tvScreens = st.screens || [];
      maxScreens = st.maxScreens || 4;
      tvLayout = st.layout === "pip" ? "pip" : "split";
      tvAudioSlot = st.audioSlot ?? 0;
      renderTargets(st.audioSlot ?? 0);
      renderScreens();
      if (st.update && st.update !== updateShown) {
        updateShown = st.update;
        say(`TvStreamer ${st.update} is out. Open TvStreamer on the TV and choose Update.`);
      }
    } catch (e) {
      $("tv-dot").className = "dot off";
      $("tv-chip").title = "Can't reach the TV";
      tvScreens = [];
      renderTargets(0);
      renderScreens();
      if (reachable === false) return;
      reachable = false;
      if (e.status === 401) say("The TV has forgotten this browser. Choose \"Use a different TV\" and connect again.", true);
      else say("Can't reach the TV. Is TvStreamer open on it, and on the same Wi-Fi?", true);
    }
  };
  poll();
  pollTimer = setInterval(poll, 1000);
}

let targetsSignature = "";

/** "Send to": one button per screen on the TV, plus a new screen while there's room. */
function renderTargets(audioSlot) {
  const screens = tvScreens;
  const signature = JSON.stringify([screens.map((s) => [s.slot, s.title]), audioSlot, maxScreens, tvLayout]);
  if (signature !== targetsSignature) {
    targetsSignature = signature;
    const valid = new Set([...screens.map((s) => s.slot), ...(screens.length < maxScreens ? ["new"] : [])]);
    if (!valid.has(target)) target = screens.length ? audioSlot : "new";
    const count = screens.length;
    const options = screens.map((s, i) => ({ value: s.slot, label: `Screen ${s.slot + 1}`, title: s.title || "Video", icon: layoutIcon(count, i) }));
    if (count && count < maxScreens) {
      options.push({ value: "new", label: "New", title: "Split the TV and add a screen", icon: layoutIcon(count + 1, count, true) });
    }
    $("targets").replaceChildren(...options.map((o) => el("button", {
      title: o.title,
      attrs: { role: "radio", "aria-checked": String(o.value === target), "aria-label": `${o.label}: ${o.title}` },
      onclick: () => { target = o.value; targetsSignature = ""; renderTargets(audioSlot); },
    }, o.icon, el("span", { textContent: o.label }))));
    $("targets").hidden = count === 0;
  }
  const toNew = target === "new" || !screens.length;
  $("send-label").textContent = !screens.length ? "Play on TV" : toNew ? "Play on a new screen" : `Play on screen ${target + 1}`;
  $("queue").hidden = toNew;
}

let screensSignature = "";
let seeking = null;          // slot being dragged, so polling doesn't fight the slider
const openQueues = new Set(); // queues the user has expanded

/** One card per TV screen: what's playing, its controls and its queue. */
function renderScreens() {
  const screens = tvScreens;
  const multi = screens.length > 1;
  $("on-tv-head").hidden = screens.length === 0;
  $("stop-all").hidden = !multi;
  renderLayoutSwitch(screens.length);
  // Rebuild the cards only when something structural changes, so clicks aren't lost mid-poll.
  const signature = JSON.stringify([tvLayout, screens.map((s) => [s.slot, s.url, s.title, s.playing, s.audio, s.live, (s.queue || []).map((q) => q.url), (s.subtitles || []).map((t) => t.label), s.subtitle, s.follow])]);
  if (signature !== screensSignature) {
    screensSignature = signature;
    $("screens").replaceChildren(...screens.map((s, i) => screenCard(s, i, screens.length, multi)));
  }
  // Progress and times change every second; update them in place.
  for (const s of screens) {
    const card = $("screens").querySelector(`[data-slot="${s.slot}"]`);
    if (!card) continue;
    const seek = card.querySelector(".seek");
    if (seeking !== s.slot) {
      seek.max = s.duration || 0;
      seek.value = s.position || 0;
      seek.disabled = s.live || !s.duration;
      seek.hidden = !!s.live;
    }
    card.querySelector(".pos").textContent = s.live ? "Live" : fmt(seeking === s.slot ? Number(seek.value) : s.position);
    card.querySelector(".dur").textContent = s.live ? "" : fmt(s.duration);
    const state = card.querySelector(".state");
    state.textContent = s.state === "error" ? (s.error || "Error") : s.state === "playing" ? "" : s.state;
    state.classList.toggle("error", s.state === "error");
  }
}

function screenCard(s, index, count, multi) {
  const slot = s.slot;
  const control = (action, value) => () => call("control", { action, slot, value });
  const queue = s.queue || [];
  // With Next and CC as well, the row has no room for the words "Bring back": show just the icon.
  const crowded = !s.live && queue.length > 0 && (s.subtitles || []).length > 0;

  const seek = el("input", { type: "range", className: "seek", min: 0, step: 1, attrs: { "aria-label": "Position" } });
  seek.addEventListener("input", () => { seeking = slot; renderScreens(); });
  seek.addEventListener("change", () => {
    const value = Number(seek.value);
    run(null, async () => { await call("control", { action: "seek", slot, value }); }).finally(() => { seeking = null; });
  });

  const queueBox = queue.length
    ? el("details", { className: "queue", open: openQueues.has(slot), ontoggle: (ev) => (ev.currentTarget.open ? openQueues.add(slot) : openQueues.delete(slot)) },
      el("summary", { textContent: `Up next: ${queue[0].title}${queue.length > 1 ? ` (+${queue.length - 1} more)` : ""}` }),
      el("ol", {}, ...queue.map((q, i) => el("li", {},
        el("span", { textContent: `${i + 1}. ${q.title}`, title: q.title }),
        iconButton("close", `Remove ${q.title} from the queue`, control("removeQueued", i))))))
    : null;

  // What happens when this video ends: the next episode from its page, unless switched off.
  const f = s.follow;
  const followBox = f && !queue.length && f.queued !== "done"
    ? el("div", { className: `follow${f.on ? " on" : ""}` },
      el("span", {
        textContent: !f.on ? "Next episode: off"
          : f.queued === "failed" ? f.error || "Couldn't queue the next episode."
          : f.queued ? "Finding the next episode…"
          : `Then: ${f.next || "the next episode, if the page has one"}`,
        title: f.on && f.queued === "failed" ? f.error || "" : "When this video ends, TvStreamer moves its tab on to the next episode and plays it here.",
      }),
      el("button", {
        className: "switch",
        attrs: { role: "switch", "aria-checked": String(f.on), "aria-label": "Play the next episode automatically" },
        title: f.on ? "Stop after this video" : "Play the next episode from the page after this one",
        onclick: (ev) => run(ev.currentTarget, async () => {
          await call("follow", { url: s.url, on: !f.on });
          f.on = !f.on;
          f.queued = f.error = null;
          screensSignature = "";
          renderScreens();
        }),
      }))
    : null;

  return el("div", { className: `screen${multi && s.audio ? " audio" : ""}`, dataset: { slot } },
    el("div", { className: "screen-head" },
      multi ? layoutIcon(count, index) : null,
      el("p", { className: "title", textContent: s.title || "Video", title: s.title || "" }),
      multi
        ? el("button", {
          className: "icon sound",
          title: s.audio ? "This screen has the sound" : tvLayout === "pip" ? "Make this the big screen, with sound" : "Play this screen's sound",
          attrs: { "aria-pressed": String(!!s.audio), "aria-label": s.audio ? "Has the sound" : tvLayout === "pip" ? "Make this the big screen" : "Move the sound here" },
          onclick: (ev) => { if (!s.audio) run(ev.currentTarget, control("audio")); },
        }, icon(s.audio ? "sound" : "muted"))
        : null),
    seek,
    el("div", { className: "time" }, el("span", { className: "pos" }), el("span", { className: "state" }), el("span", { className: "dur" })),
    el("div", { className: "controls" },
      s.live ? null : iconButton("back10", "Back 10 seconds", control("seekBy", -10)),
      iconButton(s.playing ? "pause" : "play", s.playing ? "Pause" : "Play", control("toggle"), "icon play primary"),
      s.live ? null : iconButton("fwd30", "Forward 30 seconds", control("seekBy", 30)),
      queue.length ? iconButton("next", "Skip to the next video", control("next")) : null,
      subtitleControl(s, control),
      el("span", { className: "spacer" }),
      el("button", {
        className: crowded ? "back icon" : "back",
        title: "Close this screen and carry on watching in the browser",
        attrs: crowded ? { "aria-label": "Bring back to the browser" } : {},
        onclick: (ev) => run(ev.currentTarget, async () => { await call("bringBack", { slot }); say("Carrying on in the browser."); }),
      }, icon("laptop"), crowded ? null : "Bring back"),
      iconButton("close", multi ? "Close this screen" : "Stop", control("close"))),
    queueBox,
    followBox);
}

/** Split / Corner switch: how the TV arranges several screens. Shown once something is playing. */
function renderLayoutSwitch(count) {
  const box = $("layout-switch");
  box.hidden = count === 0;
  if (box.hidden || box.dataset.layout === tvLayout) return;
  box.dataset.layout = tvLayout;
  const option = (value, label, title) => el("button", {
    type: "button",
    title,
    attrs: { role: "radio", "aria-checked": String(tvLayout === value), "aria-label": label },
    onclick: (ev) => {
      if (tvLayout === value) return;
      run(ev.currentTarget, async () => {
        await call("control", { action: "pip", value: value === "pip" ? 1 : 0 });
        tvLayout = value;
        box.dataset.layout = "";
        targetsSignature = screensSignature = "";
        renderTargets(tvAudioSlot);
        renderScreens();
      });
    },
  }, layoutIcon(2, -1, false, { corner: value === "pip", big: 0 }));
  box.replaceChildren(
    option("split", "Split screen", "Split: screens side by side"),
    option("pip", "Picture in picture", "Corner: one big, the rest small in the corner"));
}

/**
 * CC for a screen whose video has subtitles: a switch for one track, a list to pick from for more.
 */
function subtitleControl(s, control) {
  const tracks = s.subtitles || [];
  if (!tracks.length) return null;
  const on = (s.subtitle ?? -1) >= 0;
  if (tracks.length === 1) {
    const label = on ? `Hide subtitles (${tracks[0].label})` : `Show subtitles (${tracks[0].label})`;
    return el("button", {
      className: "icon cc",
      title: label,
      attrs: { "aria-pressed": String(on), "aria-label": label },
      onclick: (ev) => run(ev.currentTarget, control("subtitles", on ? -1 : 0)),
    }, icon("cc"));
  }
  const select = el("select", {
    className: "cc-select",
    title: "Subtitles",
    attrs: { "aria-label": "Subtitles" },
    onchange: () => run(select, control("subtitles", Number(select.value))),
  }, el("option", { value: "-1", textContent: "CC off" }),
  ...tracks.map((t, i) => el("option", { value: String(i), textContent: t.label })));
  select.value = String(s.subtitle ?? -1);
  select.classList.toggle("on", on);
  return select;
}

// ---------- Actions ----------

/** Sends this tab's video: "play" on the chosen screen (or a new one), or "queue" after it. */
async function send(kind) {
  const hasScreens = tvScreens.length > 0;
  const toNew = !hasScreens || target === "new";
  const mode = kind === "queue" ? "queue" : toNew && hasScreens ? "new" : "replace";
  const slot = toNew ? undefined : target;
  const r = await call("send", { tabId: tab.id, streamUrl: chosenStream(), mode, slot });
  if (mode === "queue") say(`Queued on screen ${r.slot + 1}. Keep watching here until it's up.`);
  else say(hasScreens ? `Playing on screen ${r.slot + 1}.` : "Playing on the TV.");
  target = r.slot;
  targetsSignature = "";
}

$("send").addEventListener("click", () => run($("send"), () => send("play"), "Sending to the TV…"));
$("queue").addEventListener("click", () => run($("queue"), () => send("queue"), "Adding to the queue…"));
$("queue-tabs").addEventListener("click", () => run($("queue-tabs"), async () => {
  const others = pageState?.others || [];
  const hasScreens = tvScreens.length > 0;
  const toNew = hasScreens && target === "new";
  const r = await call("queueTabs", { tabIds: others.map((o) => o.id), slot: toNew || !hasScreens ? undefined : target, newScreen: toNew });
  say(r.failed.length
    ? `Queued ${r.queued} of ${others.length} on screen ${r.slot + 1}. ${r.failed[0]}`
    : `Queued ${r.queued} ${r.queued === 1 ? "video" : "videos"} on screen ${r.slot + 1}.`, r.failed.length > 0);
  targetsSignature = "";
  checkPage();
}, "Queueing the other tabs…"));
$("stop-all").addEventListener("click", () => run($("stop-all"), async () => {
  await call("control", { action: "stop" });
  say("Stopped everything on the TV.");
}));

// TV menu: show the address and offer to switch TV.
function setMenu(open) {
  $("tv-options").hidden = !open;
  $("tv-chip").setAttribute("aria-expanded", String(open));
}
$("tv-chip").addEventListener("click", (ev) => { ev.stopPropagation(); setMenu($("tv-options").hidden); });
document.addEventListener("click", (ev) => { if (!$("tv-menu").contains(ev.target)) setMenu(false); });
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !$("tv-options").hidden) { setMenu(false); $("tv-chip").focus(); } });
$("forget").addEventListener("click", () => run($("forget"), async () => {
  const { tvBase } = await chrome.storage.local.get({ tvBase: "" });
  await call("forget");
  await chrome.storage.local.set({ lastAddress: tvBase.replace(/^https?:\/\//, "") });
  setMenu(false);
  say("");
  await render();
}));

// ---------- Finding and pairing with a TV ----------

let scanAbort = null;
let foundTvs = [];
let pickedBase = "";

const shortAddress = (base) => base.replace(/^http:\/\//, "").replace(/:8765$/, "");

function renderTvList() {
  $("tv-list").replaceChildren(...foundTvs.map((tv) => el("button", {
    type: "button",
    attrs: { role: "radio", "aria-checked": String(tv.base === pickedBase) },
    onclick: () => pickTv(tv.base),
  }, icon("tv"), el("span", { className: "name", textContent: tv.name || "TV" }),
  el("span", { className: "addr", textContent: shortAddress(tv.base) }))));
}

function pickTv(base) {
  pickedBase = base;
  $("address").value = shortAddress(base);
  renderTvList();
  $("pin").focus();
}

/** Searches the network for TVs and lists them as they turn up; picks the first one found. */
async function findTvs(lastAddress) {
  if (scanAbort) return; // already searching
  scanAbort = new AbortController();
  const signal = scanAbort.signal;
  foundTvs = [];
  renderTvList();
  $("scan-status").textContent = "Looking for TVs on your network…";
  await scan(await subnetsToSearch(lastAddress ? [lastAddress] : []), {
    firstHost: lastAddress,
    signal,
    onFound: (tv) => {
      if (foundTvs.some((t) => t.base === tv.base)) return;
      foundTvs.push(tv);
      if (!pickedBase) pickTv(tv.base);
      else renderTvList();
      $("scan-status").textContent = "Still looking for others…";
    },
  });
  if (signal.aborted) return;
  scanAbort = null;
  const n = foundTvs.length;
  $("scan-status").replaceChildren(
    n === 0 ? "No TV found. Check TvStreamer is open on the TV and it's on the same Wi-Fi."
      : n === 1 ? "Found your TV." : `Found ${n} TVs. Pick yours.`,
    " ",
    el("button", { type: "button", className: "link", textContent: "Search again", onclick: () => findTvs(lastAddress) }));
  if (!n) $("manual").open = true;
}

// Pairing: connects as soon as the fourth PIN digit is typed.
async function pair(btn) {
  await run(btn, async () => {
    if (!$("address").value.trim()) {
      $("manual").open = true;
      $("address").focus();
      throw new Error("Pick your TV, or type the address it shows.");
    }
    const r = await pairWithTv($("address").value, $("pin").value);
    say(`Connected to ${r.tvName || "the TV"}.`);
    await render();
  }, "Connecting…");
}
$("pair-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  pair(ev.submitter || $("pair-form").querySelector("button"));
});
$("pin").addEventListener("input", () => {
  $("pin").value = $("pin").value.replace(/\D/g, "").slice(0, 4);
  if ($("pin").value.length === 4 && $("address").value.trim()) pair($("pair-form").querySelector("button"));
});

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    await render();
  } catch (e) {
    say(e.message, true);
  }
})();
