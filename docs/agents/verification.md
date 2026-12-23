# Verification guide

- For bugs, reproduce the failure where practical. Record the expected and actual result, relevant logs and conditions.
- Identify the root cause before applying a targeted fix. Add regression coverage where practical.
- Use documented project commands and select focused checks for the changed behaviour, then broader relevant checks when warranted.
- Verify the original request, important edge cases and potential regressions. For data changes, check integrity, missing/duplicate records and recovery behaviour where appropriate.
- Do not run checks against live or destructive systems without authorisation.
- A passing placeholder CI step is not evidence that real tests passed.
- Report commands and outcomes, failures, skipped checks and verification limitations. Distinguish confirmed results from assumptions.
- If testing is blocked, explain why and what remains to be verified; do not claim success.
