<#
.SYNOPSIS
  One-time setup for a repo created from the template. Run from the repo folder:
    ./scripts/setup-repo.ps1
  Needs the GitHub CLI (gh), signed in as a repo admin.
  Applies settings GitHub doesn't copy from templates.
#>
# 'Continue': native gh errors are checked with $LASTEXITCODE. 'Stop' would make
# Windows PowerShell 5.1 treat any gh stderr output as a fatal error.
$ErrorActionPreference = 'Continue'
$repo = $null
$repo = gh repo view --json nameWithOwner -q .nameWithOwner
if ($LASTEXITCODE -ne 0 -or -not $repo) { Write-Error "Run this from inside a GitHub repo clone, with gh signed in."; exit 1 }
Write-Host "Setting up $repo"

# Labels (the "Template init" workflow does this too)
gh label create "user story" --repo $repo --color 1D76DB --description "Issue written as a user story" --force
gh label create "bug" --repo $repo --color D73A4A --description "Something isn't working" --force

# Private vulnerability reporting, used by SECURITY.md (GitHub offers it on public repos only)
$visibility = gh repo view $repo --json visibility -q .visibility
if ($visibility -eq 'PUBLIC') {
  gh api -X PUT "repos/$repo/private-vulnerability-reporting" --silent
} else {
  Write-Host "Skipping private vulnerability reporting: GitHub only offers it on public repos."
}

# Let workflows (brand sync) open pull requests
gh api -X PUT "repos/$repo/actions/permissions/workflow" -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true --silent

# Merge settings: squash only, tidy branches
gh repo edit $repo --enable-squash-merge --enable-merge-commit=false --enable-rebase-merge=false --delete-branch-on-merge

# Protect main: changes only by pull request with passing CI, no force-push or deletion
$ruleset = @'
{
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
}
'@
# Filter in PowerShell: Windows PowerShell 5.1 strips inner quotes from native arguments.
$existing = (gh api "repos/$repo/rulesets" 2>$null | ConvertFrom-Json) |
  Where-Object { $_.name -eq 'Protect main' } | Select-Object -ExpandProperty id
if ($existing) {
  $ruleset | gh api -X PUT "repos/$repo/rulesets/$existing" --input - --silent 2>$null
} else {
  $ruleset | gh api -X POST "repos/$repo/rulesets" --input - --silent 2>$null
}
if ($LASTEXITCODE -eq 0) {
  Write-Host "Branch protection applied to main."
} else {
  Write-Warning "Couldn't protect main. Private repos need GitHub Pro (or a paid org) for rulesets."
}

Write-Host "Done."
