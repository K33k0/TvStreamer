import { pairWithTv } from "./lib/tv.js";
import { classify, describe } from "./lib/streams.js";

const $ = (id) => document.getElementById(id);
let tab;
let pollTimer;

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

function say(text, isError = false) {
  $("message").textContent = text || "";
  $("message").classList.toggle("error", isError);
}

function fmt(seconds) {
  if (typeof seconds !== "number" || !isFinite(seconds)) return "--:--";
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  const m = Math.floor(seconds / 60) % 60;
  const h = Math.floor(seconds / 3600);
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Shows the pairing form or the main view straight from storage, without waiting on the page. */
async function showView() {
  const s = await chrome.storage.local.get({ tvBase: "", token: "", tvName: "" });
  const paired = !!(s.tvBase && s.token);
  $("pair-view").hidden = paired;
  $("main-view").hidden = !paired;
  if (!paired) {
    $("address").focus();
    return false;
  }
  $("tv-label").textContent = `${s.tvName || "TV"} · ${s.tvBase.replace(/^https?:\/\//, "")}`;
  return true;
}

async function render() {
  if (!(await showView())) return;
  startPolling();
  if (!tab) {
    $("video-hint").textContent = "No tab to send from.";
    $("send").disabled = $("queue").disabled = true;
    return;
  }
  $("video-hint").textContent = "Looking for a video…";
  const state = await call("getState", { tabId: tab.id });

  // What can be sent from this tab.
  // The page's own <video src> may not be among the streams seen on the network; list it first.
  const choices = [...state.streams];
  if (state.picked && !choices.some((s) => s.url === state.picked)) {
    choices.unshift({ url: state.picked, label: `Page video · ${describe({ url: state.picked, kind: classify(state.picked) || "file" })}` });
  }
  const select = $("stream");
  select.replaceChildren(...choices.map((s) => new Option(s.label, s.url, false, s.url === state.picked)));
  $("stream-label").hidden = choices.length < 2;
  if (state.video) {
    const where = state.video.live ? "live" : `at ${fmt(state.video.time)}`;
    $("video-hint").textContent = state.picked
      ? `Video found, ${where}.`
      : "Video found, but its stream hasn't been seen yet. Play it for a few seconds (or reload the page), then send.";
  } else {
    $("video-hint").textContent = state.streams.length ? "Stream found on this page." : "No video on this page yet. Start playing one.";
  }
  if (state.video?.encrypted) {
    $("video-hint").textContent += " This video uses DRM, so the TV may not be allowed to play it.";
  }
  $("send").disabled = $("queue").disabled = !state.picked && !state.streams.length;
}

function startPolling() {
  clearInterval(pollTimer);
  const poll = async () => {
    try {
      const st = await call("status");
      $("tv-dot").className = "dot on";
      renderScreens(st.screens || [], st.audioSlot ?? 0);
      renderTargets(st.screens || [], st.audioSlot ?? 0, st.maxScreens || 4);
    } catch (e) {
      $("tv-dot").className = "dot off";
      renderScreens([], 0);
      if (e.status === 401) say("The TV has forgotten this browser. Pair again.", true);
    }
  };
  poll();
  pollTimer = setInterval(poll, 1000);
}

/** Makes an element: el("div", { className: "x", dataset: { slot: 1 } }, child, "text"). */
function el(tag, { dataset, ...props } = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  if (dataset) Object.assign(node.dataset, dataset);
  node.append(...children);
  return node;
}

function button(text, action, slot, extra = {}) {
  return el("button", { textContent: text, title: extra.title || "", className: extra.className || "" ,
    onclick: (ev) => run(ev.currentTarget, () => act(action, slot, extra.value)) });
}

async function act(action, slot, value) {
  if (action === "bringBack") {
    await call("bringBack", { slot });
  } else {
    await call("control", { action, slot, value });
  }
}

let screensSignature = "";

/** One card per TV screen: what's playing, its controls and its queue. */
function renderScreens(screens, audioSlot) {
  $("stop-all").hidden = screens.length < 2;
  // Rebuild the cards only when something structural changes, so clicks aren't lost mid-poll.
  const signature = JSON.stringify(screens.map((s) => [s.slot, s.url, s.title, s.playing, s.audio, (s.queue || []).map((q) => q.url)]));
  if (signature !== screensSignature) {
    screensSignature = signature;
    const multi = screens.length > 1;
    $("screens").replaceChildren(...screens.map((s) => {
      const queue = s.queue || [];
      return el("div", { className: `screen${multi && s.audio ? " audio" : ""}`, dataset: { slot: s.slot } },
        el("div", { className: "screen-head" },
          el("span", { textContent: multi ? `Screen ${s.slot + 1}` : "On TV" }),
          multi
            ? (s.audio ? el("span", { className: "speaker", textContent: "🔊 Sound" })
              : button("Sound here", "audio", s.slot, { className: "sound", title: "Play this screen's sound" }))
            : ""),
        el("p", { className: "now", textContent: s.title || "Video", title: s.title || "" }),
        el("div", { className: "progress" }, el("div")),
        el("p", { className: "time" }),
        el("div", { className: "buttons" },
          button("−10s", "seekBy", s.slot, { value: -10, title: "Back 10 seconds" }),
          button(s.playing ? "Pause" : "Play", "toggle", s.slot),
          button("+30s", "seekBy", s.slot, { value: 30, title: "Forward 30 seconds" }),
          ...(queue.length ? [button("Next", "next", s.slot, { title: "Skip to the next queued video" })] : [])),
        el("div", { className: "buttons" },
          button("Bring back", "bringBack", s.slot, { className: "primary", title: "Close this screen and carry on in the browser (Alt+Shift+B for the screen with sound)" }),
          button(multi ? "Close" : "Stop", "close", s.slot)),
        queue.length
          ? el("ol", { className: "queue" }, ...queue.map((q, i) => el("li", {},
            el("span", { textContent: `${i + 1}. ${q.title}`, title: q.title }),
            button("×", "removeQueued", s.slot, { value: i, title: "Remove from queue" }))))
          : "");
    }));
  }
  // Progress and times change every second; update them in place.
  for (const s of screens) {
    const card = $("screens").querySelector(`[data-slot="${s.slot}"]`);
    if (!card) continue;
    const pct = s.duration ? Math.min(100, (s.position / s.duration) * 100) : 0;
    card.querySelector(".progress div").style.width = `${pct}%`;
    card.querySelector(".time").textContent = s.state === "error"
      ? s.error || "Error"
      : s.live ? `Live · ${s.state}` : `${fmt(s.position)} / ${fmt(s.duration)} · ${s.state}`;
  }
}

let targetsSignature = "";

/** The "Send to" list: each open screen, plus a new screen while there's room. */
function renderTargets(screens, audioSlot, maxScreens) {
  const signature = JSON.stringify([screens.map((s) => [s.slot, s.title]), audioSlot]);
  if (signature === targetsSignature) return;
  targetsSignature = signature;
  const select = $("target");
  const previous = select.value;
  const options = screens.map((s) => new Option(`Screen ${s.slot + 1} · ${s.title || "Video"}`, String(s.slot)));
  if (screens.length < maxScreens) options.push(new Option(screens.length ? "New screen (split the TV)" : "TV", "new"));
  select.replaceChildren(...options);
  const keep = options.some((o) => o.value === previous) && previous !== "";
  select.value = keep ? previous : screens.length ? String(audioSlot) : "new";
  $("target-label").hidden = screens.length === 0;
  updateSendButtons();
}

function updateSendButtons() {
  const target = $("target").value;
  const toNew = target === "new" || target === "";
  $("send").textContent = toNew && !$("target-label").hidden ? "Open on new screen" : "Play now";
  $("queue").hidden = toNew;
}

$("target").addEventListener("change", updateSendButtons);

async function run(button, work, busyText) {
  button.disabled = true;
  if (busyText) say(busyText);
  try {
    await work();
  } catch (e) {
    say(e.message, true);
  } finally {
    button.disabled = false;
  }
}

$("pair-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const btn = ev.submitter || $("pair-form").querySelector("button");
  run(btn, async () => {
    const r = await pairWithTv($("address").value, $("pin").value);
    say(`Paired with ${r.tvName || "TV"}.`);
    await render();
  }, "Pairing…");
});

$("forget").addEventListener("click", () => run($("forget"), async () => {
  await call("forget");
  clearInterval(pollTimer);
  say("");
  await render();
}));

/** Sends this tab's video: "play" on the chosen screen (or a new one), or "queue" after it. */
async function send(kind) {
  const streamUrl = $("stream-label").hidden ? undefined : $("stream").value || undefined;
  const target = $("target").value;
  const toNew = target === "new" || target === "" || $("target-label").hidden;
  const mode = kind === "queue" ? "queue" : toNew && !$("target-label").hidden ? "new" : "replace";
  const slot = toNew ? undefined : Number(target);
  const r = await call("send", { tabId: tab.id, streamUrl, mode, slot });
  say(mode === "queue" ? `Added to the queue on screen ${r.slot + 1}.` : `Playing on the TV${mode === "new" ? `, screen ${r.slot + 1}` : ""}.`);
}

$("send").addEventListener("click", () => run($("send"), () => send("play"), "Sending to TV…"));
$("queue").addEventListener("click", () => run($("queue"), () => send("queue"), "Adding to queue…"));
$("stop-all").addEventListener("click", () => run($("stop-all"), () => call("control", { action: "stop" })));

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    await render();
  } catch (e) {
    say(e.message, true);
  }
})();
