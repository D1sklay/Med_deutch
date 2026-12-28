---
name: testing
description: Select and run the right Deutsch Klinik checks for code, German learning data, TTS, sessions, PWA builds and learner-visible behavior.
---

# Testing

## Commands
- `npm run check`: syntax checks for JS/MJS.
- `npm run validate`: learning corpus and generator invariants.
- `npm test`: unit tests, TTS regressions, DOM smoke tests and corpus validation.
- `npm run build`: production-style versioned static output in ignored `dist/`.

## Choose by change
- Vocabulary, lessons, dialogues, reading or grammar data: `npm run validate` and `npm test`.
- Exercise generation, sentence checking, tenses, grammar or SRS: `npm test`, plus `npm run validate` if data changed.
- TTS/audio: `npm test` (includes `tests/tts.mjs`); check system/online modes and user gesture behavior.
- DOM/navigation/resume behavior: `npm test` (includes `tests/smoke.mjs` using linkedom).
- Build, asset discovery, service worker or PWA: `npm run check`, `npm test`, `npm run build`.

## Test architecture cautions
- Unit tests set up browser globals and localStorage mocks; isolate global state and restore it after each test.
- Smoke tests use linkedom, not a full Chromium layout engine. Assert DOM structure, accessibility attributes, navigation and interactions—not real pixel layout.
- TTS tests use mock Audio and SpeechSynthesis objects. Never depend on Google TTS or a live network in automated tests.
- Prefer deterministic tests. Inject time/randomness where the API allows it.
- A successful `npm run build` does not replace tests; a successful linkedom smoke test does not prove real-device audio or layout.
- If a browser/device capability cannot be tested in CI, label it as not tested or blocked and describe a manual check.

Add a regression test for every behavior fix. Do not add brittle source-regex assertions when a public behavior test is practical.
