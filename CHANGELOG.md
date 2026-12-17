# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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

[Unreleased]: https://github.com/K33k0/TvStreamer/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/K33k0/TvStreamer/releases/tag/v0.1.0
