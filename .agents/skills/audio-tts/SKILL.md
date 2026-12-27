---
name: audio-tts
description: Work safely with German speech synthesis, online MP3 fallback, speech recognition and audio controls across desktop and mobile browsers.
---

# Audio and TTS

Use for changes to `js/tts.js`, `js/audio.js`, speech buttons, dictation or shadowing.

## Architecture and privacy

- `js/audio.js` is the app-facing facade; TTS implementation is in `js/tts.js`.
- System speech uses browser `speechSynthesis`; online MP3 fallback uses Google Translate TTS endpoints.
- Online speech sends the requested phrase to an external Google endpoint. It must remain explicit through the user's existing TTS setting; do not add background speech or hidden requests.
- Speech recognition uses browser Web Speech APIs and is not guaranteed on every browser.

## Behavior

1. Preserve the existing modes: auto, system-only and online-only.
2. Respect browser user-gesture requirements. Prime/unlock audio synchronously from a real user gesture where needed.
3. Do not rely on an empty voice list meaning system TTS will never become available; mobile voices may load later.
4. Avoid fragile pause/resume and fake silent utterances on Android. Preserve the current fallback and cancellation safeguards.
5. Chunk long phrases without losing punctuation or cancelling a newer request when stale events arrive.
6. Do not auto-play a correct answer when the learner expects to choose when to listen.
7. Keep visible status and actionable error feedback.
8. Mock Audio, SpeechSynthesis and speech recognition in automated tests; never call a live Google endpoint in CI.

## Verification

Run `npm test` (includes `tests/tts.mjs`). Real-device checks should be explicitly labeled as manual and cover Android Chrome/WebView and iOS Safari when available.
