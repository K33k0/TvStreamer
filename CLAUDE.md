# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

<!-- Replace with: what this project is, who it's for, and the tech stack. -->

- **Stack:** TBD
- **Run locally:** TBD
- **Test:** TBD
- **Build/deploy:** TBD

## Conventions

- Releases follow [Semantic Versioning](https://semver.org/). Record every
  user-facing change in `CHANGELOG.md` under `[Unreleased]`.
- Commit messages use [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat:`, `fix:`, `docs:`, `chore:` …).
- Work on a branch and open a pull request; `main` is protected and needs CI
  (`ci.yml`) to pass.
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

<!-- Describe key directories once the project has structure. -->
