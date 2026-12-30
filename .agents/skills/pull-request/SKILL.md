---
name: pull-request
description: Prepare a focused ChatGPT-labeled PR for Deutsch Klinik with evidence, test results, deployment boundaries and no automatic merge.
---

# Pull Request

1. Confirm the branch is based on the intended current `main`; inspect `git status` and the complete diff.
2. Ensure tests and corpus validation relevant to the change have run.
3. For learner-facing code or data, run `npm run build` and inspect generated output locally; do not commit ignored `dist/`.
4. Use a concise title prefixed with `[ChatGPT]` and a body containing intent, key changes, tests, audit findings, limitations and screenshots/manual checks where relevant.
5. Check whether a previous PR from this branch is already merged. New work after a merged PR needs a new PR against current main.
6. Do not merge or deploy. The GitHub Actions workflow deploys on push to main, not on pull_request; PR checks must remain non-deploying.
7. Report PR URL, number, base/head, commit SHA, checks and anything still awaiting user review.

Do not claim a browser/device test passed if only linkedom or mocked TTS was used.
