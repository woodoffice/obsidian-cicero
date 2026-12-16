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

    controller.next();
    expect(controller.getSnapshot().currentIndex).toBe(1);

    firstCall.callbacks.onError('interrupted', 'interrupted');
    firstCall.callbacks.onEnd();
    expect(controller.getSnapshot().currentIndex).toBe(1);
    expect(controller.getSnapshot().state).toBe('starting');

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
    engine.latest().callbacks.onBoundary('word', 5, 6);

    const wordRange = controller.getSnapshot().wordRange;
    expect(wordRange).not.toBeNull();
    expect(md.slice(wordRange!.from, wordRange!.to)).toBe('Cicero');
  });

  it('changes speed while playing without losing sentence position or overlapping speech', () => {
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    const { extracted, segments } = makeFixture('First sentence. Second sentence. Third sentence.');

    controller.startSession({
      filePath: 'note.md',
      origin: 'note',
      extracted,
      segments,
      startIndex: 1,
      rate: 1.0,
      voicePreference: { voiceId: '', voiceName: '', voiceLang: '' },
    });

    const initialCall = engine.latest();
    initialCall.callbacks.onStart();

    controller.setRate(2.5);
    expect(controller.getSnapshot().currentIndex).toBe(1);
    expect(controller.getSnapshot().rate).toBe(2.5);
    expect(engine.latest().request.rate).toBe(2.5);
    expect(engine.latest().request.text).toBe('Second sentence.');

    // Stale end from the 1.0x utterance must not advance to Third sentence
    initialCall.callbacks.onEnd();
    expect(controller.getSnapshot().currentIndex).toBe(1);
  });

  it('changes speed while paused without unexpectedly resuming, then applies new rate on resume', () => {
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    const { extracted, segments } = makeFixture('First sentence. Second sentence.');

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

    const callsBeforeRateChange = engine.calls.length;
    controller.setRate(1.5);
    expect(controller.getSnapshot().state).toBe('paused');
    expect(controller.getSnapshot().rate).toBe(1.5);
    expect(engine.calls.length).toBe(callsBeforeRateChange);

    // Explicit resume speaks the current sentence at the updated 1.5x speed
    controller.resume();
    expect(engine.calls.length).toBe(callsBeforeRateChange + 1);
    expect(engine.latest().request.rate).toBe(1.5);
    expect(engine.latest().request.text).toBe('First sentence.');
  });

  it('reconciles edits elsewhere in the note seamlessly without stopping playback', () => {
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    const originalMd = 'First sentence. Second sentence. Third sentence.';
    const initial = makeFixture(originalMd);

    controller.startSession({
      filePath: 'active.md',
      origin: 'note',
      extracted: initial.extracted,
      segments: initial.segments,
      startIndex: 1,
      rate: 1.0,
      voicePreference: { voiceId: '', voiceName: '', voiceLang: '' },
    });
    engine.latest().callbacks.onStart();

    // Edit another file -> ignored
    expect(controller.reconcileEdit('other.md', initial.extracted, initial.segments)).toBe('ignored');

    // Insert a new sentence BEFORE the active sentence
    const editedMd = 'Added intro. First sentence. Second sentence. Third sentence.';
    const updated = makeFixture(editedMd);
    const result = controller.reconcileEdit('active.md', updated.extracted, updated.segments);

    expect(result).toBe('reconciled');
    const snap = controller.getSnapshot();
    expect(snap.state).toBe('playing');
    expect(snap.highlightValid).toBe(true);
    expect(snap.currentIndex).toBe(2);
    expect(snap.totalSegments).toBe(4);
    expect(editedMd.slice(snap.currentSegment!.sourceStart, snap.currentSegment!.sourceEnd)).toBe(
      'Second sentence.',
    );
  });

  it('pauses gracefully and clears invalid highlights when the active sentence itself is edited', () => {
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    const initial = makeFixture('First sentence. Second sentence. Third sentence.');

    controller.startSession({
      filePath: 'active.md',
      origin: 'note',
      extracted: initial.extracted,
      segments: initial.segments,
      startIndex: 1,
      rate: 1.0,
      voicePreference: { voiceId: '', voiceName: '', voiceLang: '' },
    });
    engine.latest().callbacks.onStart();

    // Modify the currently spoken sentence
    const editedMd = 'First sentence. Second sentence rewritten. Third sentence.';
    const updated = makeFixture(editedMd);
    const result = controller.reconcileEdit('active.md', updated.extracted, updated.segments);

    expect(result).toBe('paused');
    const snap = controller.getSnapshot();
    expect(snap.state).toBe('paused');
    expect(snap.highlightValid).toBe(false);
    expect(snap.wordRange).toBeNull();
    expect(snap.currentIndex).toBe(1);

    // Explicit play resumes cleanly from the valid rewritten sentence
    controller.resume();
    expect(engine.latest().request.text).toBe('Second sentence rewritten.');
    expect(controller.getSnapshot().highlightValid).toBe(true);
  });

  it('stops cleanly when all readable text is deleted mid-read', () => {
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    const initial = makeFixture('Only sentence.');

    controller.startSession({
      filePath: 'active.md',
      origin: 'note',
      extracted: initial.extracted,
      segments: initial.segments,
      rate: 1.0,
      voicePreference: { voiceId: '', voiceName: '', voiceLang: '' },
    });
    engine.latest().callbacks.onStart();

    const empty = makeFixture('');
    const result = controller.reconcileEdit('active.md', empty.extracted, empty.segments);
    expect(result).toBe('stopped');
    expect(controller.getSnapshot().state).toBe('idle');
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

  it('repeats the current sentence cleanly without advancing index', () => {
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    const { extracted, segments } = makeFixture('First. Second. Third.');

    controller.startSession({
      filePath: 'note.md',
      origin: 'note',
      extracted,
      segments,
      startIndex: 1,
      rate: 1.5,
      voicePreference: { voiceId: '', voiceName: '', voiceLang: '' },
    });
    const firstCall = engine.latest();
    firstCall.callbacks.onStart();

    controller.repeat();
    expect(controller.getSnapshot().currentIndex).toBe(1);
    expect(engine.latest().request.text).toBe('Second.');
    expect(engine.latest().request.rate).toBe(1.5);

    // Stale end from prior utterance must be ignored
    firstCall.callbacks.onEnd();
    expect(controller.getSnapshot().currentIndex).toBe(1);
  });
});

describe('PlaybackController narration chunking', () => {
  const pref = { voiceId: 'Ava (Premium)', voiceName: 'Ava (Premium)', voiceLang: 'en-US' };
  const md = 'One is here. Two is here. Three is here. Four is here.\n\nFive is here.';

  function start(mode: 'sentence' | 'group' | 'paragraph') {
    const engine = new MockSpeechEngine();
    const controller = new PlaybackController(engine);
    controller.setChunking(mode);
    const { extracted, segments } = makeFixture(md);
    controller.startSession({ filePath: 'n.md', origin: 'note', extracted, segments, rate: 1, voicePreference: pref });
    return { engine, controller, segments };
  }

  it('keeps one sentence per utterance by default', () => {
    const { engine } = start('sentence');
    expect(engine.latest().request.text).toBe('One is here.');
  });

  it('groups up to three sentences and continues after the group', () => {
    const { engine, controller } = start('group');
    expect(engine.latest().request.text).toBe('One is here. Two is here. Three is here.');
    engine.latest().callbacks.onEnd();
    expect(controller.getSnapshot().currentIndex).toBe(3);
    expect(engine.latest().request.text).toBe('Four is here.');
  });

  it('never crosses a paragraph break', () => {
    const { engine, controller } = start('paragraph');
    expect(engine.latest().request.text).toBe('One is here. Two is here. Three is here. Four is here.');
    engine.latest().callbacks.onEnd();
    expect(controller.getSnapshot().currentIndex).toBe(4);
    expect(engine.latest().request.text).toBe('Five is here.');
  });

  it('moves the sentence highlight and word range with word boundaries', () => {
    const { engine, controller, segments } = start('paragraph');
    const text = engine.latest().request.text;
    engine.latest().callbacks.onStart();
    engine.latest().callbacks.onBoundary('word', text.indexOf('Three'), 5);
    const snap = controller.getSnapshot();
    expect(snap.currentIndex).toBe(2);
    expect(snap.wordRange).toEqual({ from: segments[2].sourceStart, to: segments[2].sourceStart + 5 });
  });

  it('restarts from the current sentence on next, previous and speed change', () => {
    const { engine, controller } = start('group');
    const text = engine.latest().request.text;
    engine.latest().callbacks.onStart();
    engine.latest().callbacks.onBoundary('word', text.indexOf('Two'), 3);
    controller.next();
    expect(engine.latest().request.text).toBe('Three is here. Four is here.');
    controller.previous();
    expect(engine.latest().request.text).toBe('Two is here. Three is here. Four is here.');
    controller.setRate(1.5);
    expect(engine.latest().request.rate).toBe(1.5);
    expect(engine.latest().request.text).toBe('Two is here. Three is here. Four is here.');
  });
});
