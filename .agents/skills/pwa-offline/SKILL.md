---
name: pwa-offline
description: Maintain Deutsch Klinik's static PWA build, service-worker cache, offline-first guarantees and safe update behavior.
---

# PWA and Offline

Use for changes to `index.html`, `sw.js`, `manifest.webmanifest`, CSS/assets, module loading or `scripts/build.mjs`.

## Build pipeline

- `scripts/build.mjs` discovers the JavaScript ES-module graph from `js/app.js`.
- It reads the source `sw.js` asset list, calculates content hashes, versions asset URLs and injects the build version and complete cache list into generated files.
- Output is `dist/`, which is ignored by Git. Never edit or commit generated `dist/` by hand.
- `sw.js` uses a versioned cache and removes only old caches belonging to the Deutsch Klinik prefix.

## Rules

1. Keep the app usable offline for all bundled study content and local progress.
2. Do not add an online dependency to core learning flows.
3. The Google MP3 TTS cross-origin request is intentionally not cached/intercepted like same-origin assets; preserve this behavior.
4. Before adding an asset, inspect `scripts/build.mjs` and `sw.js` to see whether it is discovered automatically or must be added to the source cache list.
5. Never update generated version/hash strings manually. Run `npm run build` and inspect generated output.
6. Keep navigation and service-worker update behavior non-destructive; do not force-refresh a learner mid-session.
7. Avoid new CDN fonts, scripts, analytics or remote APIs unless explicitly approved.
8. Verify base paths, 404 fallback and manifest paths if changing deployment routing.

## Verification

Run `npm run check`, `npm test` and `npm run build`. Confirm that `dist/` is generated but remains untracked/ignored. A successful build alone does not prove offline behavior on a real device.
