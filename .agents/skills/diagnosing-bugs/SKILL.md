---
name: diagnosing-bugs
description: Diagnose difficult, intermittent or cross-module Deutsch Klinik bugs with a reproducible test and falsifiable hypotheses before editing.
---

# Diagnosing Bugs

1. Reproduce the user's exact symptom with the smallest safe test or local scenario.
2. Preserve a deterministic reproduction. Avoid live network, real user progress and external TTS.
3. Minimize the case without removing the failure.
4. For a complex issue, list 3–5 ranked hypotheses and what evidence would confirm or disprove each.
5. Inspect the complete path: mode → question generator → answer checker → session/store → SRS/UI/audio as relevant.
6. Instrument narrowly; remove temporary logging and fixtures before finishing.
7. Add a regression test before or alongside the fix.
8. Apply the smallest verified fix and rerun the original reproduction plus relevant checks.
9. Report confirmed cause separately from hypotheses and state what remains unverified.

Ask the user when their language intent, expected behavior or device-specific context materially changes the diagnosis.

Inspired by Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/diagnosing-bugs
