---
name: brainstorming
description: Plan non-trivial Deutsch Klinik changes by inspecting the current implementation, comparing alternatives and surfacing language-learning, data, privacy and offline risks before editing.
---

# Brainstorming

1. Restate the user's goal and observable acceptance criteria.
2. Inspect the current implementation, data ownership, tests and docs. Do not design against an imagined architecture.
3. Identify affected learner journeys: vocabulary, grammar, phrase construction, tenses, dialogue, reading, dictation, shadowing, SRS, progress and settings.
4. Compare realistic options and explain benefits, complexity, learner impact and risks.
5. For German examples, distinguish confirmed grammar facts from stylistic preferences and dialect/register choices.
6. If a material decision is disputed or uncertain, stop and ask. In particular ask about language meaning, acceptable alternatives, clinical wording, progress migrations, external network use and UX trade-offs.
7. Do not ask questions that can be answered by reading code or validating the corpus.
8. Present a recommended plan, affected modules, tests and open questions. Wait for approval before editing.

Do not turn every small implementation detail into a question. Choose safe reversible defaults only when the outcome is clear.
