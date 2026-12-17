# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

TvStreamer sends the video playing in a browser tab to an Android TV / Fire TV. The TV
fetches the stream itself (it is not mirroring): the browser extension finds the stream URL
and passes it, with the cookies and headers the site needs, to an app on the TV.

- **Stack:** TV app in Kotlin with Media3 ExoPlayer and NanoHTTPD (`tv-app/`, Gradle,
  minSdk 22 / targetSdk 35). Browser extension in plain JavaScript, Manifest V3, no build
  step (`extension/`).
- **Run locally:** `cd tv-app; .\gradlew.bat installDebug` with the TV connected over ADB.
  Load `extension/` unpacked in `brave://extensions` (the owner uses Brave).
- **Test:** `cd tv-app; .\gradlew.bat testDebugUnitTest` and `cd extension; npm test; npm run check`.
- **Build/deploy:** `.\gradlew.bat assembleRelease`, signed with the release key from
  `TVSTREAMER_*` env vars or `~/.gradle/gradle.properties` (on the owner's machine the
  keystore is in `C:\Users\Hybrid\.keys\tvstreamer\`); it falls back to the debug key
  without them. CI gets the key from repository secrets, and every release must use it.
  Pushing a `vX.Y.Z` tag builds the APK and extension zip and attaches them to the GitHub
  release.
- **Test device:** the owner's Fire TV Stick 4K Max (Fire OS 7, Android 9) at
  `192.168.68.101:5555` has ADB debugging on: `adb connect 192.168.68.101:5555`.

## Conventions

- Releases follow [Semantic Versioning](https://semver.org/). Record every
  user-facing change in `CHANGELOG.md` under `[Unreleased]`. Keep the version in
  `tv-app/app/build.gradle.kts`, `extension/manifest.json` and `extension/package.json` in step.
- Commit messages use [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat:`, `fix:`, `docs:`, `chore:` …).
- Work on a branch and open a pull request; `main` needs CI (`ci.yml`) to pass.
- Release by adding a version section to `CHANGELOG.md` and pushing a `vX.Y.Z`
  tag; `release.yml` does the rest.
- GitHub issues are written as user stories using the **User story** template
  and carry the `user story` label.
- Never commit secrets. Use `.env` (git-ignored) and keep `.env.example` current.
- Follow the For The Wynne brand in `brand/BRAND.md` for any user-facing text,
  colours, logos or imagery. Use `brand/tokens.css` / `brand/palette.json` for
  colours rather than hard-coding hex values. Credit products as "by For The Wynne".
- `brand/` is a copy; the master lives in `K33k0/forthewynne`. Change the brand
  there, not here. The "Brand sync" workflow opens a pull request weekly when
  the master changes.
- Cloudflare: use the `cf` CLI unless the project has a Wrangler config file.

## Layout

- `tv-app/app/src/main/java/uk/forthewynne/tvstreamer/`
  - `CastServer.kt`: HTTP API on port 8765 (`/info`, `/pair`, `/play`, `/control`, `/status`).
  - `CastService.kt`: foreground service that keeps the server running; `BootReceiver` starts it at boot.
  - `PlayerActivity.kt`: hosts up to 4 `Screen`s (1 full, 2 side by side, 3-4 in a 2x2 grid),
    decides which one has sound, and maps the TV remote's keys.
  - `Screen.kt`: one video area with its own ExoPlayer and queue. Each video gets a fresh
    player that sends the browser's headers and adds cookies per request host (`CookieJar`).
  - `PlaybackBridge.kt`: hands commands from server threads to the player on the main thread,
    and holds casts that arrive before the player screen opens.
  - `Pairing.kt`: PIN and token storage.
- `extension/`
  - `background.js`: watches `webRequest` for streams per tab, gathers cookies, talks to the TV.
  - `lib/streams.js`: pure stream detection and selection logic (unit-tested).
  - `lib/tv.js`: TV API client.
  - `popup.*`: pairing, Send to TV (target screen, play now or queue) and a remote card per screen.
- App art lives in `art/icon.svg` and `art/banner.svg`. `node scripts/render-art.mjs` renders
  them (via headless Brave/Chrome) into the extension icons and the TV app's launcher PNGs
  and 16:9 banner. Commit the PNGs.
- Fire OS 7 ignores `android:banner` for sideloaded apps and shows the square icon with grey
  bars; full tiles there come from Amazon Appstore artwork. The banner is still used on
  Android TV / Google TV. Fire TV also caches tile art per launch component, even across an
  uninstall, so after changing the icon rename the launcher `activity-alias` in the manifest.
