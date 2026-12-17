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
    $("send").disabled = true;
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
  $("send").disabled = !state.picked && !state.streams.length;
}

function startPolling() {
  clearInterval(pollTimer);
  const poll = async () => {
    try {
      const st = await call("status");
      $("tv-dot").className = "dot on";
      const active = st.state && !["idle", "stopped"].includes(st.state);
      $("remote").hidden = !active;
      if (!active) return;
      $("tv-title").textContent = st.title || "Video";
      $("toggle").textContent = st.playing ? "Pause" : "Play";
      const pct = st.duration ? Math.min(100, (st.position / st.duration) * 100) : 0;
      $("tv-progress").style.width = `${pct}%`;
      $("tv-time").textContent = st.state === "error"
        ? st.error || "Error"
        : st.live ? `Live · ${st.state}` : `${fmt(st.position)} / ${fmt(st.duration)} · ${st.state}`;
    } catch (e) {
      $("tv-dot").className = "dot off";
      $("remote").hidden = true;
      if (e.status === 401) say("The TV has forgotten this browser. Pair again.", true);
    }
  };
  poll();
  pollTimer = setInterval(poll, 1000);
}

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

$("send").addEventListener("click", () => run($("send"), async () => {
  const streamUrl = $("stream-label").hidden ? undefined : $("stream").value || undefined;
  await call("send", { tabId: tab.id, streamUrl });
  say("Sent. The video is playing on the TV.");
}, "Sending to TV…"));

$("bring-back").addEventListener("click", () => run($("bring-back"), async () => {
  await call("bringBack");
  window.close();
}));

document.querySelectorAll("[data-action]").forEach((btn) => {
  btn.addEventListener("click", () => run(btn, async () => {
    const value = btn.dataset.value === undefined ? undefined : Number(btn.dataset.value);
    await call("control", { action: btn.dataset.action, value });
  }));
});

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    await render();
  } catch (e) {
    say(e.message, true);
  }
})();
