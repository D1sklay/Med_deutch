---
name: codebase-design
description: Design focused ES-module boundaries and test seams for Deutsch Klinik without adding unnecessary frameworks or breaking offline-first behavior.
---

# Codebase Design

Use for structural changes, new modules, shared exercise engines or changes spanning UI/data/storage/audio.

- A module's interface includes its exports, data contracts, errors, side effects, timing and storage/network behavior.
- Prefer cohesive modules with useful behavior over thin pass-through wrappers.
- Keep pure German/data/exercise logic separate from DOM, browser APIs, localStorage and audio side effects.
- Reuse the common drill engine where its behavior fits; do not fork a new engine for one mode without a demonstrated need.
- Keep the data layer independent of rendering and storage.
- Expose deterministic seams for random selection, time and external browser capabilities where useful.
- Avoid abstractions introduced only to mock tests.
- Consider static ES modules, current Node/CI support, PWA precache, mobile browser/WebView and localStorage compatibility.
- If an interface change affects saved sessions, answer data, exported JSON or IDs, design migration and tests before implementation.
- Ask before adding frameworks, network services, accounts or new dependencies.

Use the deletion test: if removing a module removes complexity, it may be needless indirection; if complexity spreads to every caller, the module may be earning its place.

Inspired by Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/engineering/codebase-design
