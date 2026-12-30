---
name: tdd
description: Apply red-green-refactor to Deutsch Klinik behavior changes, grammar checking, exercise generation, progress handling and bug fixes.
---

# TDD

Use for behavior changes and reproducible bugs.

1. Identify observable learner behavior and the smallest public test seam.
2. Write a focused failing test first and confirm it fails for the expected reason.
3. Implement the smallest change that makes it pass.
4. Refactor while keeping the test green.
5. Add edge cases for punctuation/case/umlauts, German forms, alternate word order, session resume and corrupted storage where relevant.
6. Run the full `npm test` before finishing when feasible.

Use `tests/unit.mjs` for pure logic and state, `tests/tts.mjs` for mocked audio behavior, and `tests/smoke.mjs` for DOM/user journeys. Use `scripts/validate.mjs` for corpus-wide invariants.

Do not encode an unverified grammar claim in a test as if it were ground truth. Verify the rule first. Do not write tests that simply duplicate the implementation's own normalization logic.

Inspired by Matt Pocock's TDD Skill: https://github.com/mattpocock/skills/tree/main/skills/engineering/tdd
