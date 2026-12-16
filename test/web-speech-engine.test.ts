import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSpeechEngine } from '../src/engine/web-speech-engine';

class FakeUtterance {
  text: string;
  rate = 1;
  lang = '';
  voice: SpeechSynthesisVoice | null = null;
  onstart: (() => void) | null = null;
  onboundary: ((e: unknown) => void) | null = null;
  onpause: (() => void) | null = null;
  onresume: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;

  constructor(text: string) {
    this.text = text;
  }
}

describe('WebSpeechEngine', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('filters out non-local voices and calls resume() after cancel()', () => {
    const calls: string[] = [];
    const fakeVoices = [
      { name: 'Ava (Premium)', lang: 'en-US', voiceURI: 'Ava (Premium)', localService: true, default: false },
      { name: 'Cloud Voice', lang: 'en-US', voiceURI: 'Cloud Voice', localService: false, default: false },
    ] as SpeechSynthesisVoice[];

    const spoken: FakeUtterance[] = [];
    const fakeSynth = {
      getVoices: () => fakeVoices,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      cancel: () => calls.push('cancel'),
      resume: () => calls.push('resume'),
      pause: () => calls.push('pause'),
      speak: (u: FakeUtterance) => {
        calls.push('speak');
        spoken.push(u);
      },
    };

    vi.stubGlobal('window', { speechSynthesis: fakeSynth });
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);

    const engine = new WebSpeechEngine();

    // Only local voices should be returned
    const voices = engine.getVoices();
    expect(voices.map(v => v.id)).toEqual(['Ava (Premium)']);

    // speak() must call cancel() then resume() before speak(), supporting up to 3.0x rate
    engine.speak(
      { text: 'Hello.', voiceId: 'Ava (Premium)', rate: 3.0 },
      {
        onStart: () => undefined,
        onBoundary: () => undefined,
        onPause: () => undefined,
        onResume: () => undefined,
        onEnd: () => undefined,
        onError: () => undefined,
      },
    );
    expect(calls).toEqual(['cancel', 'resume', 'speak']);
    expect(spoken[0].rate).toBe(3.0);

    // stop() must call cancel() then resume()
    calls.length = 0;
    engine.stop();
    expect(calls).toEqual(['cancel', 'resume']);

    engine.dispose();
  });

  it('refuses to speak without a verified local voice', () => {
    const spoken: FakeUtterance[] = [];
    const fakeVoices = [
      { name: 'Cloud Voice', lang: 'en-US', voiceURI: 'Cloud Voice', localService: false, default: true },
    ] as SpeechSynthesisVoice[];
    vi.stubGlobal('window', {
      speechSynthesis: {
        getVoices: () => fakeVoices,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        cancel: () => undefined,
        resume: () => undefined,
        pause: () => undefined,
        speak: (u: FakeUtterance) => spoken.push(u),
      },
    });
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);

    const engine = new WebSpeechEngine();
    const errors: string[] = [];
    const callbacks = {
      onStart: () => undefined,
      onBoundary: () => undefined,
      onPause: () => undefined,
      onResume: () => undefined,
      onEnd: () => undefined,
      onError: (code: string) => errors.push(code),
    };
    engine.speak({ text: 'Hello.', voiceId: '', rate: 1 }, callbacks);
    engine.speak({ text: 'Hello.', voiceId: 'Cloud Voice', rate: 1 }, callbacks);
    expect(spoken).toHaveLength(0);
    expect(errors).toEqual(['no-local-voice', 'no-local-voice']);
    engine.dispose();
  });
});
