# Handoff and review guide

## Handoff

Keep handoffs concise and evidence-based:

- Goal and relevant constraints.
- What changed or was discovered, with file references.
- Checks performed and their exact outcomes.
- Material assumptions, risks, blockers and remaining work.

Pass findings forward instead of repeating investigations.

## Independent review

Review the relevant diff, surrounding code and test evidence without editing files unless edits are explicitly assigned. Prioritise correctness, regressions, missing tests, data loss, security and unnecessary complexity.

High-risk changes include persistence, saves, check-ins, migrations, financial calculations, database schemas, authentication, imports, exports, destructive operations and breaking API changes. Independent review is useful for these when authorised; it is not mandatory for routine changes.

List actionable findings by severity (blocking, should fix, minor), with file and line references and the reason each matters. Distinguish confirmed defects from uncertainty. If nothing is blocking, say so, including any verification limits.

Do not merge or release without authorisation.
