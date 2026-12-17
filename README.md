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
adb install -r TvStreamer-0.1.0.apk
```

Accept the debugging prompt on the TV the first time. On Android TV, use the same commands after turning on developer options and USB debugging.

Open **TvStreamer** on the TV. It shows the TV's address and a 4-digit PIN. After that, the app starts itself when the TV boots, so you don't need to open it again.

### 2. Install the browser extension

1. Download `TvStreamer-extension-<version>.zip` from the release and unzip it (or use the [`extension/`](extension) folder from this repo).
2. Open `brave://extensions` (or `chrome://extensions`, `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.
4. Pin the TvStreamer icon to the toolbar.

### 3. Pair

Click the TvStreamer icon, enter the address and PIN shown on the TV, and click **Pair with TV**. You only do this once.

## Usage

- **Send:** start a video playing, then click the TvStreamer icon and **Send to TV**. You can also press **Alt+Shift+T**, or right-click the page and choose **Send video to TV**.
- **Control:** the popup works as a remote while the TV is playing: back 10 s, play/pause, forward 30 s, stop. The TV remote works too.
- **Bring back:** **Bring back to laptop** (or **Alt+Shift+B**) stops the TV and carries on in the browser from the same point.
- **Wrong stream?** If a page has loaded several streams (an advert, say), the popup shows a **Stream** list. Pick the right one before sending.
- **Forget browsers:** **Forget paired browsers** on the TV unpairs every browser and makes a new PIN.

### What works and what doesn't

Works with sites that play ordinary HLS, DASH or MP4 video: most free video sites, news sites, self-hosted media, many live streams and sites that protect streams with cookies, signed URLs or Referer checks.

Doesn't work with:

- **DRM-protected services** (Netflix, Disney+, Prime Video and similar). Their licences are tied to the browser, so the TV isn't allowed to decrypt the video. If a site's licence server accepts a plain request, the extension passes it on and it may work, but don't count on it.
- **YouTube.** It doesn't use standard stream URLs. Use the YouTube app's own cast feature.
- **Streams locked to the browser session** in ways that can't be copied (one-time tokens, per-request signatures made in JavaScript).
- **Older Fire TV sticks on Fire OS 5** can fail on HTTPS sites that use Let's Encrypt certificates, because Android 5 doesn't trust them.

If the TV can't play a stream, it shows the error, and the popup shows it too.

### Security

- Only browsers that know the TV's PIN can send it anything. After 5 wrong PINs, pairing locks for a minute.
- Your cookies for the stream's hosts are sent to the TV over your home network without encryption. Use TvStreamer only on networks you trust.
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

After changing the extension, click the reload icon on its card in the extensions page. To redraw the icons from the brand monogram, run `./extension/scripts/make-icons.ps1`.

### TV API

The extension talks to the TV over HTTP on port 8765. Everything except `/info` and `/pair` needs `Authorization: Bearer <token>`.

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/info` | | `{app, version, name, paired}` |
| POST | `/pair` | `{pin}` | `{token}` |
| POST | `/play` | `{url, mimeType?, title, pageUrl, userAgent, headers, cookies[], startPosition, live, drm?}` | `{ok}` |
| POST | `/control` | `{action: play\|pause\|toggle\|seek\|seekBy\|volume\|stop, value?}` | status |
| GET | `/status` | | `{state, playing, position, duration, live, title, error?}` |

## Contributing

Issues are written as user stories. Use the **User story** issue template.

## Versioning & releases

Releases follow [Semantic Versioning](https://semver.org/). To release, move the
`[Unreleased]` entries in [CHANGELOG.md](CHANGELOG.md) under a new version heading,
update the version in `tv-app/app/build.gradle.kts`, `extension/manifest.json` and
`extension/package.json`, then push a matching tag (`git tag v1.2.0 && git push origin v1.2.0`).
The release workflow builds the APK and the extension zip and publishes a GitHub release
with that changelog section as its notes.

## Security

See [SECURITY.md](SECURITY.md).

## Brand

TvStreamer by For The Wynne. Brand guidelines and assets are in [brand/](brand/BRAND.md).

## License

Proprietary — all rights reserved. See [LICENSE](LICENSE).
