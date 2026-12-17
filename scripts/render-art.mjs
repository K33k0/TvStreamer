// Renders art/icon.svg and art/banner.svg into the PNGs the TV app and the extension use.
// Drives a Chromium browser (Brave, Chrome or Edge) over the DevTools protocol so gradients
// and fonts render exactly. Needs Node 22+ (built-in WebSocket).
//   node scripts/render-art.mjs
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const browserPath = [
  process.env.BROWSER,
  "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
if (!browserPath) throw new Error("Needs Brave, Chrome, Edge or Chromium (or set BROWSER)");

const res = join(root, "tv-app/app/src/main/res");
const jobs = [
  ...[16, 32, 48, 128].map((s) => ({ art: "icon", w: s, h: s, out: join(root, `extension/icons/icon${s}.png`) })),
  ...[["mdpi", 48], ["hdpi", 72], ["xhdpi", 96], ["xxhdpi", 144], ["xxxhdpi", 192]]
    .map(([d, s]) => ({ art: "icon", w: s, h: s, out: join(res, `mipmap-${d}/ic_launcher.png`) })),
  // The 16:9 home-screen tile on Android TV / Google TV (Fire OS 7 shows the square icon for
  // sideloaded apps instead). 320x180 is the standard size; 640x360 keeps it sharp on 4K sets.
  { art: "banner", w: 320, h: 180, out: join(res, "drawable/banner.png") },
  { art: "banner", w: 640, h: 360, out: join(res, "drawable-xhdpi/banner.png") },
];

const font = pathToFileURL(join(root, "brand/fonts/JetBrainsMono-Regular.ttf")).href;
const page = (svg, w, h) => `<!DOCTYPE html><html><head><style>
@font-face { font-family: 'JetBrains Mono'; src: url('${font}'); }
html, body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; background: transparent; }
svg { display: block; width: ${w}px; height: ${h}px; }
</style></head><body>${svg}</body></html>`;

const work = mkdtempSync(join(tmpdir(), "tvs-art-"));
const port = 9400 + Math.floor(Math.random() * 400);
const browser = spawn(browserPath, [
  "--headless=new", "--hide-scrollbars", "--no-first-run", `--user-data-dir=${join(work, "profile")}`,
  `--remote-debugging-port=${port}`, "about:blank",
], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, nextId = 1;
const waiting = new Map();
const send = (method, params = {}, sessionId) => {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
};

try {
  let version;
  for (let i = 0; i < 60 && !version; i++) {
    await sleep(250);
    version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null);
  }
  if (!version) throw new Error("Browser didn't start");
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result);
  });

  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } }, sessionId);

  for (const job of jobs) {
    const svg = readFileSync(join(root, `art/${job.art}.svg`), "utf8");
    const file = join(work, "page.html");
    writeFileSync(file, page(svg, job.w, job.h));
    await send("Emulation.setDeviceMetricsOverride", { width: job.w, height: job.h, deviceScaleFactor: 1, mobile: false }, sessionId);
    await send("Page.navigate", { url: pathToFileURL(file).href }, sessionId);
    await sleep(400); // let the web font load
    const shot = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: job.w, height: job.h, scale: 1 } }, sessionId);
    mkdirSync(dirname(job.out), { recursive: true });
    writeFileSync(job.out, Buffer.from(shot.data, "base64"));
    console.log(`  ${job.out.slice(root.length + 1)} (${job.w}x${job.h})`);
  }
} finally {
  ws?.close();
  browser.kill();
  await sleep(500);
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
