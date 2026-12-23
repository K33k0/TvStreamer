# Implementation guide

- Inspect the working tree and applicable AGENTS.md files. Preserve existing work and understand nearby patterns before changing files.
- Identify the requested outcome, constraints and relevant project commands.
- Make scoped, maintainable changes using existing architecture and naming conventions. Avoid unrelated refactors and new dependencies unless justified.
- Consider backwards compatibility, edge cases, invalid or missing inputs, duplicates, data integrity, permissions and failure recovery where applicable.
- For migrations or persistence changes, consider existing data, idempotency, rollback and recovery before proposing irreversible operations.
- Update relevant documentation, tests and changelog entries where appropriate.
- Do not deploy, publish, push or change shared resources without task authorisation.
- If requirements are materially unclear, report the decision needed rather than guessing.
- Follow [verification](verification.md) and [handoff](handoff.md) before reporting completion.
