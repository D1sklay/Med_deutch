---
name: german-content-quality
description: Review and author German learning content for grammatical correctness, idiomatic usage, medical register, Russian translation and A0–A2 suitability.
---

# German Content Quality

Use for any learner-facing German phrase, translation, explanation, vocabulary item, verb form, dialogue, exercise answer or grammar rule.

## Quality checklist

1. **Grammar:** verify conjugation, tense, auxiliary (haben/sein), Partizip II, case, article, adjective ending, preposition government, separable prefix, word order and punctuation.
2. **Meaning:** ensure the German and Russian sides express the same meaning in the given context. Preserve aspect, time reference, person, number and modality.
3. **Naturalness:** distinguish grammatical but unnatural wording from genuinely idiomatic German. Check collocations and typical usage.
4. **Register:** label colloquial, neutral, formal, written and clinical language accurately. A patient-facing phrase may differ from documentation language.
5. **Level:** keep A0/A1/A2 vocabulary and syntax appropriate. If a necessary term is above level, explain it rather than silently simplifying away its meaning.
6. **Medical wording:** do not change clinical meaning to make a phrase easier. Never invent diagnosis, dosage, treatment or advice. This is a language trainer, not a medical decision-support system.
7. **Alternatives:** accept alternate word orders only when grammar, meaning, emphasis and context support them. Record why each alternative is valid.
8. **Explanations:** explain the cause of the form, not merely label it correct. If the parser cannot reliably identify a construction, state the limitation rather than inventing syntax.

## Verification

- Use `research` and reliable linguistic references for disputed rules or subtle usage.
- Cross-check irregular forms against `js/data/verb-forms.js` and existing vocabulary.
- Check examples in context, not as isolated strings.
- Ask the user when the intended meaning, clinical context or acceptable register is unclear.
- Do not use the generated answer itself as the only evidence that the answer is linguistically correct.

For language content, correctness outranks the number of examples. Do not pad the corpus with questionable phrases.
