#!/usr/bin/env bash
# One-time setup for a repo created from the template (macOS, Linux, Git Bash).
# Run from the repo folder:  ./scripts/setup-repo.sh
# Needs the GitHub CLI (gh), signed in as a repo admin.
# Applies settings GitHub doesn't copy from templates. Same as setup-repo.ps1.
set -euo pipefail

repo=$(gh repo view --json nameWithOwner -q .nameWithOwner)
echo "Setting up $repo"

# Labels (the "Template init" workflow does this too)
gh label create "user story" --repo "$repo" --color 1D76DB --description "Issue written as a user story" --force
gh label create "bug" --repo "$repo" --color D73A4A --description "Something isn't working" --force

# Private vulnerability reporting, used by SECURITY.md (GitHub offers it on public repos only)
if [ "$(gh repo view "$repo" --json visibility -q .visibility)" = "PUBLIC" ]; then
  gh api -X PUT "repos/$repo/private-vulnerability-reporting" --silent
else
  echo "Skipping private vulnerability reporting: GitHub only offers it on public repos."
fi

# Let workflows (brand sync) open pull requests
gh api -X PUT "repos/$repo/actions/permissions/workflow" -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true --silent

# Merge settings: squash only, tidy branches
gh repo edit "$repo" --enable-squash-merge --enable-merge-commit=false --enable-rebase-merge=false --delete-branch-on-merge

# Protect main: changes only by pull request with passing CI, no force-push or deletion
ruleset='{
  "name": "Protect main",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 0,
        "dismiss_stale_reviews_on_push": false,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": false } },
    { "type": "required_status_checks", "parameters": {
        "strict_required_status_checks_policy": false,
        "required_status_checks": [ { "context": "check" } ] } }
  ]
}'
existing=$(gh api "repos/$repo/rulesets" -q '.[] | select(.name=="Protect main") | .id' 2>/dev/null || true)
if [ -n "$existing" ]; then
  method=PUT; endpoint="repos/$repo/rulesets/$existing"
else
  method=POST; endpoint="repos/$repo/rulesets"
fi
if printf '%s' "$ruleset" | gh api -X "$method" "$endpoint" --input - --silent 2>/dev/null; then
  echo "Branch protection applied to main."
else
  echo "Warning: couldn't protect main. Private repos need GitHub Pro (or a paid org) for rulesets." >&2
fi

echo "Done."
