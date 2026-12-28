---
name: srs-progress
description: Change the local learning state, SRS scheduler, mistake queues, favorites, exports/imports or resumable sessions without losing existing learner progress.
---

# SRS and Progress

Use before changing `js/srs.js`, `js/store.js`, `js/session.js`, card IDs or any mode that records answers.

## Core contracts

- `js/srs.js` is pure scheduling logic (SM-2/Anki-like); `js/store.js` owns `deutsch_klinik_state_v1`, persistence, backups, SRS updates, mistake journals and JSON import/export.
- `js/session.js` serializes and sanitizes active questions/sessions; modes use stable session keys such as `drill:tenses`.
- Existing vocabulary IDs are progress keys. Never casually change an ID or remove a card.
- Progress is local to the browser. Do not add cloud sync or account assumptions.

## Change rules

1. Model old and new state shape explicitly.
2. New fields need safe defaults when old exports/localStorage lack them.
3. Sanitize all imported values; preserve size limits and forbidden-key protections.
4. Keep the two backup generations and recovery behavior intact.
5. For incompatible formats, implement a one-way migration with a regression test; do not overwrite old data before validating the new state.
6. Preserve unfinished sessions: question index, score, typed draft, generated question data and settings must restore consistently.
7. A new task's IDs and serialized fields must survive navigation and reload.
8. Verify that answers schedule SRS exactly once and that modes intentionally excluded from SRS remain excluded (for example the speed sprint).
9. Do not change scheduling intervals or rating semantics without explaining learner impact and asking when the trade-off is disputed.

## Tests

Use deterministic time/randomness. Cover old-format import, malformed data, backup fallback, active-session sanitization, typed draft restoration and stable IDs. Run `npm test`.
