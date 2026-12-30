---
name: repository-audit
description: Independently audit a Deutsch Klinik diff for regressions in German content, exercise correctness, progress compatibility, privacy, audio, PWA behavior and scope.
---

# Repository Audit

1. Compare the complete branch diff with its base. Inspect every changed file and nearby call sites.
2. Verify scope: no unrelated formatting, generated output, user data, credentials, local backups or temporary files.
3. Check language content: grammar, word order, verb forms, article/plural, translation, track and CEFR level.
4. Check exercise behavior: prompts match expected answers; strict checking accepts only justified alternatives; distractors are valid; no accidental answer leakage.
5. Check state: stable IDs, old localStorage keys, active session serialization, export/import and recovery remain compatible.
6. Check privacy: no silent network calls, telemetry, secrets or real user data.
7. Check audio: no automatic speech where user expects manual playback; user gesture and fallback logic preserved.
8. Check PWA: generated dist not committed; build hashes and service-worker asset list are correct.
9. Run relevant tests and validate all changed data.
10. Report findings by severity with file/line, reproducible scenario, impact and fix. If no findings, state what was and was not verified.

Do not treat passing tests as proof of linguistic correctness. Have a separate language/content pass for German-facing changes.
