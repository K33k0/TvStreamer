# Template changelog

Changes to **K33k0/TemplateRepo** itself. Repos created from the template don't
get this file; the "Template init" workflow removes it on their first push.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the template adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.1] - 2026-12-07

### Fixed

- Setup scripts skip private vulnerability reporting on private repos, where
  GitHub doesn't offer it, instead of failing.
- `setup-repo.ps1` works in Windows PowerShell 5.1: the branch protection lookup
  no longer breaks on quoted arguments, and `gh` errors no longer stop the script.
- `SECURITY.md` tells reporters of private repos to contact the owner directly.

## [1.0.0] - 2026-12-07

### Added

- Starter `README.md`, `CHANGELOG.md`, `CLAUDE.md` and all-rights-reserved `LICENSE`.
- For The Wynne brand kit in `brand/`, copied from `K33k0/forthewynne`, with a
  weekly "Brand sync" workflow that opens a pull request when the master changes.
- User story and bug issue forms, pull request template and `CODEOWNERS`.
- Workflows: CI stub, release from a version tag, template init (labels and
  first-run clean-up), brand sync. Dependabot for GitHub Actions.
- `scripts/setup-repo.ps1` (Windows) and `scripts/setup-repo.sh` (macOS/Linux)
  for repo settings GitHub doesn't copy from templates.
- `.env.example`, `SECURITY.md`, `.editorconfig`, `.gitattributes`, `.gitignore`.

[Unreleased]: https://github.com/K33k0/TemplateRepo/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/K33k0/TemplateRepo/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/K33k0/TemplateRepo/releases/tag/v1.0.0
