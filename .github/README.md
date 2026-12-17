# TemplateRepo

The template every For The Wynne repository starts from. It gives each new repo
the same licence, docs, brand kit, issue forms and workflows.

## Create a repo from it

```bash
gh repo create <name> --template K33k0/TemplateRepo --private --clone
cd <name>
```

Then run the one-time setup script for your platform:

| Platform | Command |
| --- | --- |
| Windows (PowerShell) | `./scripts/setup-repo.ps1` |
| macOS / Linux / Git Bash | `./scripts/setup-repo.sh` |

Both need the [GitHub CLI](https://cli.github.com/) signed in as a repo admin.
They apply what GitHub doesn't copy from templates: labels, squash-only merges,
letting workflows open pull requests, private vulnerability reporting (public
repos only) and protecting `main` (private repos need GitHub Pro; without it the
script warns and carries on). Both are safe to re-run.

## What happens automatically

On the new repo's first push, the **Template init** workflow:

- creates the `user story` and `bug` labels;
- replaces "Project Name" in `README.md` with the repo's name;
- removes this file and the template's own changelog, so the repo starts with
  its project README and a clean `CHANGELOG.md`.

Every Monday, **Brand sync** opens a pull request if the master brand in
[K33k0/forthewynne](https://github.com/K33k0/forthewynne/tree/main/brand) has changed.

## What's inside

| Path | What it is |
| --- | --- |
| `README.md`, `CHANGELOG.md`, `CLAUDE.md` | Starters for the new project |
| `LICENSE` | All rights reserved |
| `brand/` | For The Wynne guidelines, logos, colour tokens and fonts |
| `.github/ISSUE_TEMPLATE/` | User story and bug forms (issues are user stories) |
| `.github/workflows/` | CI stub, release, template init, brand sync |
| `.github/dependabot.yml` | Weekly updates for GitHub Actions; add your stack |
| `scripts/` | One-time setup scripts |

## Changing the template

Edit and push to `main`, then record the change in
[TEMPLATE_CHANGELOG.md](TEMPLATE_CHANGELOG.md). Release a new template version by
pushing a `vX.Y.Z` tag. Existing repos aren't updated; only new ones get the change.
