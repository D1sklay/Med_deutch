---
name: code-review
description: Review Deutsch Klinik changes for correctness, maintainability, learner impact, German language quality, data safety and offline compatibility.
---

# Code Review

Review the diff, not the author's summary. Prioritize:
1. Incorrect behavior or broken user flows.
2. Wrong German forms, grammar, idiomaticity, medical register or translation.
3. Incorrect exercise acceptance, answer leakage or unbalanced generation.
4. Lost or corrupted SRS progress, session state, IDs or JSON compatibility.
5. Unsafe HTML, import sanitization or accidental external requests.
6. Mobile, keyboard, screen-reader, PWA and audio regressions.
7. Missing tests or misleading documentation.

For each finding give severity, file/line, concrete reproduction and impact. Do not report style preferences as bugs. Do not silently rewrite product requirements; ask when a material choice is ambiguous.
