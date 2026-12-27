---
name: exercise-design
description: Design and maintain German practice tasks, sentence construction, tense drills, grammar generators, strict answer checking and adaptive difficulty.
---

# Exercise Design

Use when changing question generation, prompts, answer evaluation, task balance, hints, explanations or difficulty.

## Existing architecture

- Shared generators and question factories: `js/exercises.js`.
- Shared interactive drill engine and strict sentence comparison: `js/modes/drill.js`.
- Sentence construction and adaptive difficulty: `js/modes/sentences.js`.
- Tense training with manual full-sentence input: `js/modes/tenses.js`.
- Grammar rules and per-rule generators: `js/data/grammar.js`, UI in `js/modes/grammar.js`.
- Sentence tokenization and evaluation: `js/build.js`, `js/verb-endings.js`.
- Irregular verb paradigms and form recognition: `js/data/verb-forms.js`.

## Design rules

1. Start from the learning objective: recall, form selection, word order, listening, production or recognition. Do not mix multiple goals accidentally.
2. Prefer active recall for productive skills. In the tense mode, preserve manual typing of the complete sentence rather than reverting to tile assembly unless explicitly requested.
3. Balance tracks (Alltag/Klinik), tenses and task forms deliberately. If the requested design calls for affirmative, negative and interrogative sentences, alternate them intentionally and test the distribution; do not rely on random chance or superficial punctuation edits.
4. Keep each prompt sufficient to determine the target without revealing the answer. For Plusquamperfekt or other context-sensitive forms, include the required temporal context.
5. Keep answer checking strict: normalize only irrelevant differences (case/punctuation/approved spelling variants). Do not accept arbitrary word reorderings or wrong verb endings.
6. Add alternate answers only when linguistically verified; preserve exact semantic content and the same required words.
7. Avoid ambiguous prompts with multiple plausible solutions unless the exercise explicitly teaches alternatives.
8. Feedback should explain the grammatical reason and identify form/position errors. Do not claim a syntax role when the analyzer cannot determine it.
9. Adapt difficulty between rounds using measured performance, not within a round in a way that surprises the learner. Preserve chosen settings and resumable sessions.
10. Ensure question IDs are stable enough for session restoration and error review.

## Verification

- Unit-test generator distribution, edge cases, strict checking and alternatives.
- Test the full interaction in `tests/smoke.mjs`.
- Validate the corpus and run `npm test`.
- Test session resume with an in-progress typed draft.
- Review actual German output independently with `german-content-quality`.

Never weaken checking merely to make a test pass or inflate success rates.
