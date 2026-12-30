# Third-party Skill references and adaptations

The Skills in this repository are original project-specific instructions or adaptations of general workflows. No upstream Skill files are vendored verbatim. Each local Skill is edited for Deutsch Klinik's static offline-first architecture, Russian-speaking learner, German A0–A2 curriculum and existing test/state model.

## Vercel

- Skills CLI and discovery workflow: https://github.com/vercel-labs/skills
- Adapted local Skill: `find-skills`
- Upstream project license: MIT (see upstream repository).

- Browser automation: https://github.com/vercel-labs/agent-browser
- Adapted local Skill: `agent-browser` (discovery-only stub; detailed instructions are served by the installed CLI).
- Upstream project license: Apache-2.0 (see upstream repository).

## Matt Pocock

- Collection: https://github.com/mattpocock/skills
- Adapted local Skills: `grill-me`, `tdd`, `diagnosing-bugs`, `research`, `codebase-design`.
- Upstream project license: MIT (see upstream repository).

## Local adaptations

Project-specific Skills authored for this repository:
- `german-content-quality`
- `exercise-design`
- `learning-corpus`
- `srs-progress`
- `audio-tts`
- `pwa-offline`

Existing `AGENTS.md` and repository security/privacy rules take precedence over all external Skills. Review upstream changes before updating; never overwrite local adaptations blindly. The `skills` CLI and `agent-browser` are optional tools and are not installed as application dependencies.
