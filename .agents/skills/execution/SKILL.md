---
name: execution
description: Implement an approved Deutsch Klinik plan in a focused branch while preserving offline-first behavior, language correctness and existing learner progress.
---

# Execution

## Preconditions
- Read `AGENTS.md` and relevant Skills.
- Confirm branch, base commit and clean working state.
- Confirm the user approved the scope and any material product/language decisions.

## Implementation
1. Follow existing ES-module and DOM patterns; avoid frameworks and dependencies for local changes.
2. Change one coherent slice at a time.
3. Keep Alltag, Klinik and mixed tracks correctly separated.
4. Preserve deterministic vocabulary IDs, SRS state, JSON import/export and resumable sessions.
5. Escape data rendered into HTML; sanitize imported/session data at the storage boundary.
6. Keep online TTS opt-in according to existing settings; do not introduce new network requests silently.
7. Update tests and corpus validation alongside behavior/data.
8. If a disputed or high-impact decision appears, stop and ask instead of guessing.
9. Do not edit generated `dist/`; rebuild it with `npm run build` for verification.

## Finish
Run the relevant checks from `testing`, then `code-review` and `repository-audit`. Report changed files, behavior, test results, assumptions and branch/commit. Never merge or deploy without explicit permission.
