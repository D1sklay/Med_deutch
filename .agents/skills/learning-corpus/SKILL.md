---
name: learning-corpus
description: Safely add or edit Deutsch Klinik vocabulary, grammar rules, lessons, dialogues, reading texts and verb paradigms while preserving IDs, tracks, CEFR levels and provenance.
---

# Learning Corpus

Use when editing `js/data/` or adding learner-facing learning material.

## Data ownership

- Vocabulary: `js/data/vocab_alltag.js`, `vocab_klinik.js`, `vocab_health_system.js`; shared constructors and stable IDs: `js/data/helpers.js`; registry/deduplication: `js/data/index.js`.
- Lessons: `js/data/lessons.js`.
- Dialogues: `js/data/dialogues.js`.
- Reading texts: `js/data/texts.js`.
- Grammar and generators: `js/data/grammar.js`.
- Irregular verb paradigms and form detection: `js/data/verb-forms.js`.
- Sentence transformation templates: `js/data/satzbau.js`.

Inspect the target file's conventions and existing entries before editing. Do not create a parallel data format when the existing constructors suffice.

## Rules

1. Keep the track correct: `basis`, `alltag` or `klinik`; keep level in A0/A1/A2.
2. Preserve existing IDs. Vocabulary IDs are generated from topic + normalized German text; changing either can orphan local SRS progress. Use `LEGACY_ID_MAP` only for intentional migrations and add tests.
3. Check duplicates across the complete corpus, not only the current file.
4. Each entry must satisfy the data schema and have accurate German/Russian text. Include article/plural for nouns where applicable and a useful example where the data convention expects one.
5. Keep German capitalization, umlauts and ß correct. Do not replace umlauts with ASCII unless the field is specifically a normalization/alias.
6. Do not invent missing content from a partial screenshot, memory or a similar textbook. Mark gaps and ask for the source.
7. If importing user-provided material, preserve wording and ordering, note corrections and cite the source/page when available.
8. Check license and provenance before adding third-party text or images. Do not add images from the internet without explicit request.
9. Keep generator and corpus in sync; avoid hand-editing generated artifacts without updating the source generator or explaining why that is necessary.

## Validation

Run `npm run validate` and `npm test`. Inspect warnings and counts; do not suppress a duplicate or malformed item simply to get a green result. Report omissions, corrections and uncertain entries.
