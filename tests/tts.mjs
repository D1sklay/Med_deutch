/**
 * Регрессии мобильной озвучки без реальной сети и реального браузера.
 * Запуск: node tests/tts.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SILENT_PREFIX = 'data:audio/wav';
let moduleId = 0;
let passed = 0;

class MockAudio {
  constructor() {
    this.listeners = new Map();
    this._src = '';
    this.paused = true;
    this.error = null;
    this.playCalls = [];
    this.pauseCalls = 0;
    MockAudio.instances.push(this);
  }

  set src(value) { this._src = String(value); }
  get src() { return this._src; }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  dispatch(type) {
    for (const fn of [...(this.listeners.get(type) || [])]) fn({});
  }
  pause() { this.pauseCalls++; this.paused = true; }
  load() {}
  play() {
    this.paused = false;
    this.playCalls.push(this.src);
    // Неразрешённый silent play имитирует браузер, который ещё не вернул
    // ни playing, ни отклонение Promise.
    return new Promise(() => {});
  }
}
MockAudio.instances = [];

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const gesture = { type: 'pointerdown', target: null };

async function withTts(Audio, fn, userAgent = 'Android MiuiBrowser') {
  const previousWindow = globalThis.window;
  MockAudio.instances.length = 0;
  globalThis.window = {
    navigator: { userAgent, onLine: true },
    Audio,
    speechSynthesis: {
      getVoices: () => [],
      speak() {},
      cancel() {},
      addEventListener() {},
      removeEventListener() {},
    },
  };
  let tts;
  try {
    tts = await import(`${ROOT}/js/tts.js?regression=${++moduleId}`);
    await fn(tts);
  } finally {
    try { tts?.stopSpeaking(); } finally { globalThis.window = previousWindow; }
  }
}

async function test(name, fn) {
  await fn();
  passed++;
  console.log('  ✓', name);
}

await test('unlock: старые события не завершают повторную разблокировку', async () => {
  class DeferredUnlockAudio extends MockAudio {
    constructor() {
      super();
      this.unlockCalls = [];
    }
    play() {
      this.paused = false;
      this.playCalls.push(this.src);
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
      this.unlockCalls.push({ resolve, reject });
      return promise;
    }
  }

  await withTts(DeferredUnlockAudio, async (tts) => {
    tts.primeSpeech(gesture);
    const audio = MockAudio.instances.at(-1);
    assert.equal(audio.unlockCalls.length, 1);
    const stalePlaying = [...audio.listeners.get('playing')][0];

    tts.stopSpeaking();
    tts.primeSpeech(gesture);
    assert.equal(audio.unlockCalls.length, 2, 'после отмены unlock не был повторён');
    stalePlaying();
    audio.unlockCalls[0].reject(Object.assign(new Error('old unlock'), { name: 'NotAllowedError' }));
    await tick();

    // Старое отклонение не должно сбросить состояние второго play().
    tts.primeSpeech(gesture);
    assert.equal(audio.unlockCalls.length, 2, 'старое отклонение запустило лишний unlock');
    audio.unlockCalls[1].resolve();
    await tick();
    tts.primeSpeech(gesture);
    assert.equal(audio.unlockCalls.length, 2, 'успешный unlock не был сохранён');
  });
});

await test('MP3 события: поздние события старого src не завершают новую фразу', async () => {
  await withTts(MockAudio, async (tts) => {
    tts.primeSpeech(gesture);
    const audio = MockAudio.instances.at(-1);
    const first = tts.speakAsync('Hallo', { engine: 'online' });
    const firstUrl = audio.playCalls.filter((src) => src.startsWith('https://')).at(-1);
    assert.ok(firstUrl, 'первая интернет-фраза не запущена');
    const oldHandlers = Object.fromEntries(['playing', 'error', 'ended'].map((type) => [
      type, [...(audio.listeners.get(type) || [])].at(-1),
    ]));

    let secondError = false;
    const second = tts.speakAsync('Hallo zwei', {
      engine: 'online',
      onError: () => { secondError = true; },
    });
    const secondUrl = audio.playCalls.filter((src) => src.startsWith('https://')).at(-1);
    assert.ok(secondUrl && secondUrl !== firstUrl, 'вторая фраза не сменила src');
    const pausesBeforeStaleEvents = audio.pauseCalls;
    for (const type of ['playing', 'error', 'ended']) oldHandlers[type]?.();
    assert.equal(audio.src, secondUrl, 'старое событие изменило текущий src');
    assert.equal(audio.pauseCalls, pausesBeforeStaleEvents, 'старое событие остановило новую фразу');

    audio.dispatch('ended');
    assert.equal(await first, false);
    assert.equal(await second, true);
    assert.equal(secondError, false);
  });
});

await test('explicit online: MP3 play вызывается синхронно в жесте', async () => {
  let gestureActive = true;
  const mp3Calls = [];
  class ImmediateAudio extends MockAudio {
    play() {
      this.paused = false;
      this.playCalls.push(this.src);
      if (this.src.startsWith(SILENT_PREFIX)) return new Promise(() => {});
      mp3Calls.push({ src: this.src, active: gestureActive });
      queueMicrotask(() => {
        this.dispatch('playing');
        this.dispatch('ended');
      });
      return Promise.resolve();
    }
  }

  await withTts(ImmediateAudio, async (tts) => {
    const result = tts.speakAsync('Guten Tag', { engine: 'online' });
    gestureActive = false;
    assert.equal(mp3Calls.length, 1, 'MP3 play отложился после жеста');
    assert.equal(mp3Calls[0].active, true, 'MP3 play потерял user activation');
    assert.equal(await result, true);
  });
});

await test('NotAllowedError: ошибка воспроизведения передаётся в onError', async () => {
  class BlockedAudio extends MockAudio {
    play() {
      this.paused = false;
      this.playCalls.push(this.src);
      if (this.src.startsWith(SILENT_PREFIX)) return new Promise(() => {});
      return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
    }
  }

  await withTts(BlockedAudio, async (tts) => {
    let message = '';
    let meta = null;
    const result = await tts.speakAsync('Guten Tag', {
      engine: 'online',
      onError: (text, details) => { message = text; meta = details; },
    });
    assert.equal(result, false);
    assert.match(message, /кнопку озвучки/);
    assert.equal(meta.auto, false);
    assert.equal(meta.engine, 'online');
    assert.equal(meta.playbackError.name, 'NotAllowedError');
    assert.equal(meta.playbackError.message, 'blocked');
  });
});

await test('pending auto: обычное касание запускает фразу без таймера', async () => {
  let gestureActive = true;
  const mp3Calls = [];
  class ImmediateAudio extends MockAudio {
    play() {
      this.paused = false;
      this.playCalls.push(this.src);
      if (this.src.startsWith(SILENT_PREFIX)) return new Promise(() => {});
      mp3Calls.push({ src: this.src, active: gestureActive });
      queueMicrotask(() => {
        this.dispatch('playing');
        this.dispatch('ended');
      });
      return Promise.resolve();
    }
  }

  await withTts(ImmediateAudio, async (tts) => {
    const pending = tts.speakAsync('Guten Tag', { auto: true, engine: 'online' });
    assert.equal(tts.getTTSStatus().state, 'waiting');
    const instanceCount = MockAudio.instances.length;
    tts.primeSpeech({ type: 'pointerdown', target: { closest: () => null } });
    gestureActive = false;

    assert.equal(MockAudio.instances.length, instanceCount + 1);
    const audio = MockAudio.instances.at(-1);
    assert.ok(audio.playCalls.some((src) => src.startsWith('https://')), 'автоозвучка не запустилась в жесте');
    assert.ok(mp3Calls.length > 0 && mp3Calls.every((call) => call.active), 'отложенный play потерял жест');
    assert.equal(await pending, true);
  });
});

console.log(`TTS регрессии пройдены: ${passed}`);
