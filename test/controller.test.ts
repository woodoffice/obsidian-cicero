import { describe, expect, it } from 'vitest';
import {
  EngineCapabilities,
  SpeakCallbacks,
  SpeakRequest,
  SpeechEngine,
  VoiceInfo,
} from '../src/engine/types';
import { PlaybackController } from '../src/playback/controller';
import { DEFAULT_EXTRACTION_OPTIONS, extractSpeechFromMarkdown } from '../src/text/markdown-extractor';
import { segmentSpeech } from '../src/text/segmenter';

class MockSpeechEngine implements SpeechEngine {
  readonly id = 'mock';
  capabilities: EngineCapabilities;
  voices: VoiceInfo[];
  calls: { request: SpeakRequest; callbacks: SpeakCallbacks }[] = [];
  pauseCount = 0;
  resumeCount = 0;
  stopCount = 0;

  constructor(options?: { supportsPause?: boolean; voices?: VoiceInfo[] }) {
    this.capabilities = {
      supportsPause: options?.supportsPause ?? true,
      supportsWordBoundary: true,
      isLocalOnly: true,
    };
    this.voices = options?.voices ?? [
      {
        id: 'Ava (Premium)',
        name: 'Ava (Premium)',
        lang: 'en-US',
        localService: true,
        isDefault: false,
        quality: 'premium',
      },
    ];
  }

  isAvailable(): boolean {
    return true;
  }

  getVoices(): VoiceInfo[] {
    return this.voices;
  }

  refreshVoices(): VoiceInfo[] {
    return this.voices;
  }

  speak(request: SpeakRequest, callbacks: SpeakCallbacks): void {
    this.calls.push({ request, callbacks });
  }

  pause(): void {
    this.pauseCount += 1;
  }

  resume(): void {
    this.resumeCount += 1;
  }

  stop(): void {
    this.stopCount += 1;
  }

  onVoicesChanged(): () => void {
    return () => undefined;
  }

  dispose(): void {
    this.stop();
  }

  latest(): { request: SpeakRequest; callbacks: SpeakCallbacks } {
    return this.calls[this.calls.length - 1];
  }
}

function makeFixture(md: string) {
  const extracted = extractSpeechFromMarkdown(md, DEFAULT_EXTRACTION_OPTIONS);
  const segments = segmentSpeech(extracted, { locale: 'en-US' });
  return { extracted, segments };
}

describe('PlaybackController', () => {
  it('transitions through starting, playing, paused, next, and completed', () => {
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    const { extracted, segments } = makeFixture('First sentence. Second sentence.');

    controller.startSession({
      filePath: 'note.md',
      origin: 'note',
      extracted,
      segments,
      rate: 1.0,
      voicePreference: { voiceId: 'Ava (Premium)', voiceName: 'Ava (Premium)', voiceLang: 'en-US' },
    });

    expect(controller.getSnapshot().state).toBe('starting');
    expect(controller.getSnapshot().currentIndex).toBe(0);

    engine.latest().callbacks.onStart();
    expect(controller.getSnapshot().state).toBe('playing');

    controller.pause();
    expect(controller.getSnapshot().state).toBe('paused');
    expect(engine.pauseCount).toBe(1);

    controller.resume();
    expect(controller.getSnapshot().state).toBe('playing');
    expect(engine.resumeCount).toBe(1);

    // Finish first sentence -> automatically starts second
    engine.latest().callbacks.onEnd();
    expect(controller.getSnapshot().currentIndex).toBe(1);
    expect(controller.getSnapshot().state).toBe('starting');

    engine.latest().callbacks.onStart();
    engine.latest().callbacks.onEnd();
    expect(controller.getSnapshot().state).toBe('completed');
  });

  it('ignores stale callbacks from cancelled utterances and old sessions', () => {
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    const { extracted, segments } = makeFixture('One. Two. Three.');

    controller.startSession({
      filePath: 'note.md',
      origin: 'note',
      extracted,
      segments,
      rate: 1.0,
      voicePreference: { voiceId: '', voiceName: '', voiceLang: '' },
    });

    const firstCall = engine.calls[0];
    firstCall.callbacks.onStart();

    // Jump to next sentence
    controller.next();
    expect(controller.getSnapshot().currentIndex).toBe(1);

    // Stale error & end from first utterance must be ignored
    firstCall.callbacks.onError('interrupted', 'interrupted');
    firstCall.callbacks.onEnd();
    expect(controller.getSnapshot().currentIndex).toBe(1);
    expect(controller.getSnapshot().state).toBe('starting');

    // Stop completely; stale start from second utterance must be ignored
    const secondCall = engine.calls[1];
    controller.stop();
    expect(controller.getSnapshot().state).toBe('idle');
    secondCall.callbacks.onStart();
    secondCall.callbacks.onEnd();
    expect(controller.getSnapshot().state).toBe('idle');
  });

  it('maps word boundary events back to exact Markdown source offsets', () => {
    const md = 'Read **Cicero** aloud.';
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    const { extracted, segments } = makeFixture(md);

    controller.startSession({
      filePath: 'note.md',
      origin: 'note',
      extracted,
      segments,
      rate: 1.0,
      voicePreference: { voiceId: '', voiceName: '', voiceLang: '' },
    });

    engine.latest().callbacks.onStart();
    // "Read Cicero aloud." -> "Cicero" starts at index 5, length 6
    engine.latest().callbacks.onBoundary('word', 5, 6);

    const wordRange = controller.getSnapshot().wordRange;
    expect(wordRange).not.toBeNull();
    expect(md.slice(wordRange!.from, wordRange!.to)).toBe('Cicero');
  });

  it('stops and flags editedMidRead only when the active note is edited', () => {
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    const { extracted, segments } = makeFixture('First. Second.');

    controller.startSession({
      filePath: 'active.md',
      origin: 'note',
      extracted,
      segments,
      rate: 1.0,
      voicePreference: { voiceId: '', voiceName: '', voiceLang: '' },
    });
    engine.latest().callbacks.onStart();

    // Editing another file has no effect
    controller.notifyNoteEdited('other.md');
    expect(controller.getSnapshot().state).toBe('playing');
    expect(controller.getSnapshot().editedMidRead).toBe(false);

    // Editing the active file stops playback and flags editedMidRead
    controller.notifyNoteEdited('active.md');
    expect(controller.getSnapshot().state).toBe('idle');
    expect(controller.getSnapshot().editedMidRead).toBe(true);
  });

  it('uses queue-level pause fallback when engine does not support native pause', () => {
    const engine = new MockSpeechEngine({ supportsPause: false });
    const controller = new PlaybackController(engine);
    const { extracted, segments } = makeFixture('One. Two.');

    controller.startSession({
      filePath: 'note.md',
      origin: 'note',
      extracted,
      segments,
      rate: 1.0,
      voicePreference: { voiceId: '', voiceName: '', voiceLang: '' },
    });
    engine.latest().callbacks.onStart();

    controller.pause();
    expect(controller.getSnapshot().state).toBe('paused');
    expect(engine.pauseCount).toBe(0);

    const callsBeforeResume = engine.calls.length;
    controller.resume();
    expect(engine.calls.length).toBe(callsBeforeResume + 1);
    expect(controller.getSnapshot().currentIndex).toBe(0);
  });
});
