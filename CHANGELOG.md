# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.6.0] - 2026-12-18

### Changed

- When several videos share the TV, their titles show for 3 seconds when a video starts
  or the layout changes, then fade. A press on the remote or a command from
  the browser brings them back for another 3 seconds, so a corner video is just the picture.

## [0.5.0] - 2026-12-17

### Security

- The connection between the browser and the TV is encrypted. Pairing agrees a key (ECDH on
  P-384), and every call after it, with your cookies, stream addresses and titles, is sealed
  with AES-256-GCM. Replayed or altered messages are refused. Browsers paired with an older
  version switch over by themselves; then the TV refuses their unencrypted calls.

### Added

- Next episode: when a video on the TV nears its end, TvStreamer moves its tab on to the next
  episode and queues it on the same screen, so a series keeps playing. It finds the page's
  **Next episode** link or button, or a link to the next episode number. Each screen's card
  says what's next, with a switch to stop after the current video.
- **Queue the other video tabs too**: one click queues the videos in all your other tabs.

### Fixed

- A video queued on a screen whose video had already finished now plays straight away instead
  of waiting.

## [0.4.0] - 2026-12-17

### Added

- Picture in picture: a **Corner** layout next to split screen. The video with sound fills the
  TV and the others play small down the right-hand side. Switch with the popup's new
  Split / Corner switch or the remote's Menu button; the arrows change which video is big.
- Subtitles. The page's subtitle tracks go to the TV with the video, along with subtitle
  files it loads, and HLS and DASH subtitles now show too. If the page was showing
  subtitles, so does the TV. Each screen's card in the popup gets a **CC** switch, or a
  language list when there are several tracks.
- The extension finds TvStreamer TVs on your network: pick yours from the list and type the
  PIN, no address needed. If the router gives the TV a new address later, the extension finds
  it again by itself.
- The TV app checks GitHub for new releases. When one is out, its home screen shows
  **Update to x.y.z**: press it to download the release and install it over the current
  version, keeping your pairing. The extension popup also says when an update is waiting.
  The first time, Fire OS asks you to allow TvStreamer to install apps.
- A "Buy me a coffee" link to Ko-fi in the extension popup, on the TV app's home screen and
  in the README, plus a Sponsor button on the GitHub repository.

## [0.3.0] - 2026-12-17

### Changed

- The TV app APK is signed with a fixed release key, so future releases install over the
  previous one and keep your pairing. Upgrading from 0.1.0 still needs an uninstall first.
- Simpler extension popup. Sending this tab's video comes first, with one big **Play on TV**
  button: one click when nothing else is on the TV. Screens on the TV are picked with
  buttons showing where each sits, instead of a dropdown, and the button says where the video
  will go.
- The stream list is tucked under **Wrong video?**, with the best guess marked.
- Each screen's card is a compact remote: drag the bar to seek, icon buttons for play/pause
  and skipping, a speaker to move the sound, and the queue folded into **Up next**.
- Pairing connects as soon as the fourth PIN digit is typed. The TV's name at the top opens
  **Use a different TV**, which remembers the last address.
- Messages appear under the header, and confirmations clear themselves. The popup keeps
  checking the page until a video turns up, so there's no need to reopen it.
- The TV reports the name set in its settings (e.g. "Living room Fire TV") rather than its
  model code, and its on-screen instructions match the new popup.

## [0.2.0] - 2026-12-17

### Added

- Split screen: show up to four videos on the TV at once. One fills the screen, two sit side
  by side, and three or four share a 2x2 grid. Each screen picks a lower quality while
  sharing, so the TV can decode them all.
- Only one screen plays sound, outlined in pink. Move the sound with the remote's arrow keys
  or "Sound here" in the popup. Back on the remote closes the screen with sound.
- Queues: each screen has its own queue and plays the next video when one ends. Skip ahead,
  or remove queued videos, from the popup.
- In the popup, "Send to" chooses a screen or a new screen, with "Play now" and "Add to queue".
  Each screen gets its own card with controls, "Bring back" and its queue.
- Right-click menu items "Send video to a new TV screen" and "Add video to TV queue".

- The browser's whole session is forwarded per video server: every header it sent (cookies as
  sent, Origin, Referer, sec-fetch and client-hint headers), so the TV's requests match the
  browser's. Cookies from video players embedded from another site are included too.
- When the browser was redirected to the video (for example, from a protected link to a CDN),
  the TV is sent the final address, so it skips bot checks only a real browser can pass.
- When a server refuses the TV, the error names the server and says whether a browser
  session for it was seen.

### Changed

- New TvStreamer icon (a picture landing on a TV) for the TV app and the browser extension,
  plus a 16:9 banner for Android TV home screens. On Fire TV, sideloaded apps always show the
  square icon in their tile.
- "Bring back to laptop" closes only the screen it's pressed on (Alt+Shift+B: the screen
  with sound) and leaves the others playing.
- Queueing a video leaves the browser video playing.

## [0.1.0] - 2026-12-17

### Added

- Project created from [K33k0/TemplateRepo](https://github.com/K33k0/TemplateRepo).
- Android TV / Fire TV app that receives videos from the browser and plays them full screen,
  fetching the stream directly with the browser's cookies, headers and user agent.
- PIN pairing, so only paired browsers can send videos to the TV.
- The TV app starts listening when the TV boots.
- Browser extension (Chrome, Brave, Edge) that detects HLS, DASH and MP4 streams on the
  page and sends them to the TV from the current position, pausing the browser video.
- Remote control in the extension popup: play/pause, skip, stop and live progress.
- "Bring back to laptop": stops the TV and resumes the browser video from the TV's position.
- Keyboard shortcuts (Alt+Shift+T to send, Alt+Shift+B to bring back) and a right-click
  "Send video to TV" menu item.
- Stream picker for pages that load more than one stream, such as an advert before the video.

[Unreleased]: https://github.com/K33k0/TvStreamer/compare/v0.6.0...HEAD
[0.6.0]: https://github.com/K33k0/TvStreamer/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/K33k0/TvStreamer/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/K33k0/TvStreamer/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/K33k0/TvStreamer/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/K33k0/TvStreamer/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/K33k0/TvStreamer/releases/tag/v0.1.0
