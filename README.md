# TvStreamer

> Send the video you're watching in your browser to your Android TV or Fire TV. The TV streams it directly from the website, so it isn't screen mirroring: think picture-in-picture, but the picture is on the TV.

TvStreamer has two parts:

- **TV app** ([`tv-app/`](tv-app)): an Android TV / Fire TV app that waits for videos and plays them full screen with ExoPlayer (Media3).
- **Browser extension** ([`extension/`](extension)): a Chrome-style extension (works in Chrome, Brave and Edge) that finds the stream behind the video you're watching and hands it to the TV.

## How it works

1. While a page plays a video, the extension watches its network requests for the stream: an HLS playlist (`.m3u8`), a DASH manifest (`.mpd`) or a plain video file. It records the request headers the site used (Referer, Origin, auth tokens).
2. When you press **Send to TV**, the extension sends the TV the stream URL, those headers, your browser's user agent, and the cookies for the stream's hosts. It also sends the current position.
3. The TV fetches the stream itself, as your browser would, and starts at the same point. The laptop video pauses.
4. **Bring back to laptop** stops the TV and resumes the browser video from where the TV got to.

The laptop doesn't relay any video. Once the TV has the stream, you can close the laptop lid.

## Getting started

### 1. Install the TV app

Download `TvStreamer-<version>.apk` from the [latest release](https://github.com/K33k0/TvStreamer/releases), or build it yourself (see [Development](#development)).

**Fire TV:** turn on *Settings → My Fire TV → Developer options → ADB debugging* (and *Apps from unknown sources*). Then, from a computer with the Android platform tools:

```powershell
adb connect <tv-ip>:5555
```

```powershell
adb install -r TvStreamer-0.2.0.apk
```

Accept the debugging prompt on the TV the first time. Releases from 0.2.0 on are signed with the same key, so `adb install -r` upgrades in place and keeps your pairing. If you have 0.1.0 or a build you made yourself, uninstall it first (`adb uninstall uk.forthewynne.tvstreamer`) and pair again. On Android TV, use the same commands after turning on developer options and USB debugging.

Open **TvStreamer** on the TV. It shows the TV's address and a 4-digit PIN. After that, the app starts itself when the TV boots, so you don't need to open it again.

**Updates:** the app checks this repository's releases. When a new one is out, its home screen shows **Update to x.y.z** (and the extension popup mentions it). Press it to install the new version over the old one. The first time, the TV asks you to allow TvStreamer to install apps.

### 2. Install the browser extension

1. Download `TvStreamer-extension-<version>.zip` from the release and unzip it (or use the [`extension/`](extension) folder from this repo).
2. Open `brave://extensions` (or `chrome://extensions`, `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.
4. Pin the TvStreamer icon to the toolbar.

### 3. Pair

Click the TvStreamer icon. It searches your network and lists the TVs it finds: pick yours and type the PIN shown on the TV. If it doesn't find the TV, choose **Not listed?** and type the address the TV shows. It connects as soon as the PIN is in. You only do this once, even if the TV's address changes later. To switch TV later, click the TV's name at the top of the popup and choose **Use a different TV**.

## Usage

- **Send:** start a video playing, then click the TvStreamer icon and **Play on TV**. You can also press **Alt+Shift+T**, or right-click the page and choose **Send video to TV**.
- **Split screen:** once something is playing, the popup shows a button for each screen on the TV, each with a small picture of where it sits, plus **New**. Pick one and the main button says where the video will go (**Play on screen 2**, **Play on a new screen**). Up to four videos show at once: one fills the TV, two sit side by side, three or four share a 2×2 grid. While screens share the TV, each plays at lower quality so the TV can keep up.
- **Picture in picture:** the switch next to **On the TV** picks **Split** or **Corner**. In Corner, the video with sound fills the TV and the others play small down the right-hand side. A video sent to a new screen goes into the corner, and choosing a screen's speaker makes it the big one. On the remote, the arrows change which video is big and **Menu** (☰) switches between Split and Corner.
- **Sound:** only one screen plays sound, outlined in pink. Click the speaker on a screen's card in the popup, or use the TV remote's arrow keys. On the remote, **OK** shows that screen's controls and **Back** closes it.
- **Queue:** pick a screen and press **Add to queue**. That screen plays the video when its current one ends. A screen's card shows **Up next**; open it to remove videos, or press the skip button to jump ahead. The right-click menu also has **Add video to TV queue** and **Send video to a new TV screen**.
- **Next episode:** when a video sent to the TV is two minutes from its end, TvStreamer moves its browser tab on to the next episode (a **Next episode** link or button, or a link to the next number in the address, such as `s01e05` → `s01e06`) and queues it on the same screen, so a whole series plays on. If the page has already moved on by itself, that video is queued. A screen's card says what comes next; its switch turns this off for that video. The tab must stay open.
- **Every video tab:** when other tabs have videos too, **Queue the other N video tabs too** under **Play on TV** queues them all, in tab order, on the chosen screen.
- **Subtitles:** subtitles on the page go to the TV with the video: `<track>` files, tracks a player builds from script, and subtitle files the page loads. HLS and DASH streams bring their own. If the page was showing subtitles, the TV shows them too. A screen's card gets **CC**: a switch for one track, or a list to pick the language when there are several. On the TV, press **OK** and use the player's subtitle button.
- **Control:** each screen has a card in the popup that works as a remote: drag the bar to seek, back 10 s, play/pause, forward 30 s, and × to close. **Stop all** closes every screen.
- **Bring back:** **Bring back** on a screen's card closes that screen and carries on in the browser from the same point. **Alt+Shift+B** does this for the screen with sound.
- **Wrong video?** If a page has loaded several streams (an advert, say), open **Wrong video?** under the Play button and pick the right one before sending.
- **Forget browsers:** **Forget paired browsers** on the TV unpairs every browser and makes a new PIN.

### What works and what doesn't

Works with sites that play ordinary HLS, DASH or MP4 video: most free video sites, news sites, self-hosted media, many live streams and sites that protect streams with cookies, signed URLs or Referer checks.

Doesn't work with:

- **DRM-protected services** (Netflix, Disney+, Prime Video and similar). Their licences are tied to the browser, so the TV isn't allowed to decrypt the video. If a site's licence server accepts a plain request, the extension passes it on and it may work, but don't count on it.
- **YouTube.** It doesn't use standard stream URLs. Use the YouTube app's own cast feature.
- **Streams locked to the browser session** in ways that can't be copied (one-time tokens, per-request signatures made in JavaScript).
- **Older Fire TV sticks on Fire OS 5** can fail on HTTPS sites that use Let's Encrypt certificates, because Android 5 doesn't trust them.

Signed stream addresses expire, so a tab queued a long time ahead may fail when its turn comes. Send it again from its tab.

If the TV can't play a stream, it shows the error, and the popup shows it too.

### Security

- Only browsers that know the TV's PIN can send it anything. After 5 wrong PINs, pairing locks for a minute.
- Everything the browser sends the TV after pairing is encrypted: cookies, headers, stream addresses, titles, and the TV's replies. When you pair, the browser and TV agree a key (ECDH on P-384); it never crosses the network. Each message is sealed with AES-256-GCM for one endpoint and refused if it is changed or sent again.
- Browsers paired with an older version switch to encryption by themselves the first time they talk to the updated TV. After that the TV refuses unencrypted calls from them.
- Pairing itself is the weak moment: someone able to intercept and alter traffic on your network while you pair could put themselves in the middle. A 4-digit PIN can't fully prevent that. Pair on a network you trust; afterwards, watching the network shows nothing useful.
- `/info` (the TV's name, version and id, used to find it) is not encrypted.
- The TV app listens on port 8765 on your local network.

## Development

**TV app:** needs JDK 17 and the Android SDK (platform 35).

```powershell
cd tv-app; .\gradlew.bat assembleDebug testDebugUnitTest
```

The APK is written to `tv-app/app/build/outputs/apk/debug/app-debug.apk`. To install it on a connected TV:

```powershell
cd tv-app; .\gradlew.bat installDebug
```

**Extension:** plain JavaScript with no build step. Tests use Node's built-in test runner.

```powershell
cd extension; npm test; npm run check
```

After changing the extension, click the reload icon on its card in the extensions page. To redraw the icons and TV banner after editing `art/icon.svg` or `art/banner.svg`, run `node scripts/render-art.mjs` (needs Brave, Chrome or Edge).

### TV API

The extension talks to the TV over HTTP on port 8765. Everything except `/info` and `/pair` needs `Authorization: Bearer <token>`.

After pairing, calls are encrypted (`Seal.kt` on the TV, `lib/seal.js` in the extension). `/pair` takes the browser's raw P-384 public key as `key` (base64) and returns the TV's; HKDF-SHA256 of the ECDH secret (salt `TvStreamer`, info `seal v1 <token>`) gives the AES-256-GCM key. Every call below is then a `POST` with `Content-Type: application/x-tvstreamer-sealed` and body `{iv, data}`, sealing `{ts, body}` with associated data `<token>\n<path>`. The reply is sealed the same way with `<token>\n<path>\nreply\n<iv>`. A browser paired without a key calls `POST /pair/upgrade` `{key}` once to get one. The tables show the contents.

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/info` | | `{app, version, name, id, paired, sealed}` |
| POST | `/pair` | `{pin, key?}` | `{token, key?}` |
| POST | `/pair/upgrade` | `{key}` | `{key}` |
| POST | `/play` | `{url, mimeType?, title, pageUrl, userAgent, headers, cookies[], startPosition, live, drm?, mode?, slot?}` | `{ok, slot}` |
| POST | `/control` | `{action, slot?, value?}` | status |
| GET | `/status` | | `{screens[], audioSlot, maxScreens}` plus the fields of the screen with sound |

- `mode` is `replace` (default: play on screen `slot`, or the screen with sound), `new` (open another screen, up to 4) or `queue` (play after the current video on screen `slot`).
- `slot` is the 0-based screen number.
- Actions: `play`, `pause`, `toggle`, `seek`, `seekBy`, `volume`, `next`, `audio` (give this screen the sound), `close` (one screen), `removeQueued` (`value` is the queue position), `clearQueue`, `stop` (all screens), `subtitles` (`value` is the track number from `subtitles`, -1 = off, none = switch on or off), `pip` (`value` 1 = corner layout, 0 = split, none = switch).
- `/status` also reports `layout`: `"split"` or `"pip"`.
- Each entry in `screens` is `{slot, state, playing, position, duration, live, volume, audio, title, url, error?, queue: [{title, url}], subtitles?: [{label, language}], subtitle?}`, where `subtitle` is the track showing (-1 for none).
- `/play` accepts `subtitles: [{url | data, mimeType, language, label, default}]`: a file the TV fetches with the video's session, or WebVTT text in `data`.

## Contributing

Issues are written as user stories. Use the **User story** issue template.

## Versioning & releases

Releases follow [Semantic Versioning](https://semver.org/). To release, move the
`[Unreleased]` entries in [CHANGELOG.md](CHANGELOG.md) under a new version heading,
update the version in `tv-app/app/build.gradle.kts`, `extension/manifest.json` and
`extension/package.json`, then push a matching tag (`git tag v1.2.0 && git push origin v1.2.0`).
The release workflow builds the APK and the extension zip and publishes a GitHub release
with that changelog section as its notes.

The APK is signed with the project's release key, which CI reads from the repository
secrets `TVSTREAMER_KEYSTORE_B64` (the keystore, base64), `TVSTREAMER_KEYSTORE_PASSWORD`,
`TVSTREAMER_KEY_ALIAS` and `TVSTREAMER_KEY_PASSWORD`; the release job fails if they are
missing. Local `assembleRelease` uses the same names from environment variables or
`~/.gradle/gradle.properties` (`TVSTREAMER_KEYSTORE` is the keystore's path) and falls back
to the debug key without them. Keep a backup of the keystore and its passwords: if the key
is lost, the next release can't install over the old one and every user has to uninstall,
losing their pairing.

## Security

See [SECURITY.md](SECURITY.md).

## Brand

TvStreamer by For The Wynne. Brand guidelines and assets are in [brand/](brand/BRAND.md).

## Support

Enjoying TvStreamer? [Buy me a coffee on Ko-fi](https://ko-fi.com/ftwynne).

## License

Proprietary — all rights reserved. See [LICENSE](LICENSE).
