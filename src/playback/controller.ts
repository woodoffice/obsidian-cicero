import { SpeechEngine, VoiceInfo, VoicePreference, resolveVoice } from '../engine/types';
import { ExtractedSpeech, SourceRange, mapSpeechRangeToSource } from '../text/markdown-extractor';
import { SpeechSegment } from '../text/segmenter';

export type PlaybackState = 'idle' | 'starting' | 'playing' | 'paused' | 'completed' | 'error';

export type SessionOrigin = 'note' | 'selection' | 'cursor';

export interface PlaybackSnapshot {
  state: PlaybackState;
  sessionId: number;
  filePath: string | null;
  origin: SessionOrigin | null;
  currentIndex: number;
  totalSegments: number;
  currentSegment: SpeechSegment | null;
  wordRange: SourceRange | null;
  rate: number;
  activeVoice: VoiceInfo | null;
  errorMessage: string | null;
  editedMidRead: boolean;
}

export interface StartSessionParams {
  filePath: string;
  origin: SessionOrigin;
  extracted: ExtractedSpeech;
  segments: SpeechSegment[];
  startIndex?: number;
  rate: number;
  voicePreference: VoicePreference;
}

type SnapshotListener = (snapshot: PlaybackSnapshot) => void;

export class PlaybackController {
  private readonly engine: SpeechEngine;
  private readonly listeners = new Set<SnapshotListener>();

  private state: PlaybackState = 'idle';
  private sessionId = 0;
  private utteranceToken = 0;
  private filePath: string | null = null;
  private origin: SessionOrigin | null = null;
  private extracted: ExtractedSpeech | null = null;
  private segments: SpeechSegment[] = [];
  private currentIndex = 0;
  private wordRange: SourceRange | null = null;
  private rate = 1.0;
  private voicePreference: VoicePreference = { voiceId: '', voiceName: '', voiceLang: '' };
  private activeVoice: VoiceInfo | null = null;
  private errorMessage: string | null = null;
  private editedMidRead = false;

  constructor(engine: SpeechEngine) {
    this.engine = engine;
  }

  getSnapshot(): PlaybackSnapshot {
    const currentSegment =
      this.segments.length > 0 && this.currentIndex >= 0 && this.currentIndex < this.segments.length
        ? this.segments[this.currentIndex]
        : null;

    return {
      state: this.state,
      sessionId: this.sessionId,
      filePath: this.filePath,
      origin: this.origin,
      currentIndex: this.currentIndex,
      totalSegments: this.segments.length,
      currentSegment,
      wordRange: this.wordRange,
      rate: this.rate,
      activeVoice: this.activeVoice,
      errorMessage: this.errorMessage,
      editedMidRead: this.editedMidRead,
    };
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  startSession(params: StartSessionParams): void {
    this.engine.stop();
    this.sessionId += 1;
    this.utteranceToken += 1;

    this.filePath = params.filePath;
    this.origin = params.origin;
    this.extracted = params.extracted;
    this.segments = params.segments;
    this.rate = params.rate;
    this.voicePreference = { ...params.voicePreference };
    this.activeVoice = resolveVoice(this.engine.getVoices(), this.voicePreference);
    this.wordRange = null;
    this.errorMessage = null;
    this.editedMidRead = false;

    if (this.segments.length === 0) {
      this.state = 'idle';
      this.currentIndex = 0;
      this.emit();
      return;
    }

    const startIdx = Math.max(0, Math.min(params.startIndex ?? 0, this.segments.length - 1));
    this.currentIndex = startIdx;
    this.speakCurrent();
  }

  togglePlayPause(): void {
    if (this.state === 'playing' || this.state === 'starting') {
      this.pause();
    } else if (this.state === 'paused') {
      this.resume();
    } else if (this.state === 'completed' && this.segments.length > 0) {
      this.currentIndex = 0;
      this.speakCurrent();
    }
  }

  pause(): void {
    if (this.state !== 'playing' && this.state !== 'starting') return;
    if (this.engine.capabilities.supportsPause) {
      this.state = 'paused';
      this.engine.pause();
      this.emit();
    } else {
      // Queue-level pause fallback
      this.utteranceToken += 1;
      this.engine.stop();
      this.state = 'paused';
      this.emit();
    }
  }

  resume(): void {
    if (this.state !== 'paused') return;
    if (this.engine.capabilities.supportsPause) {
      this.state = 'playing';
      this.engine.resume();
      this.emit();
    } else {
      this.speakCurrent();
    }
  }

  stop(): void {
    this.sessionId += 1;
    this.utteranceToken += 1;
    this.engine.stop();
    this.state = 'idle';
    this.wordRange = null;
    this.errorMessage = null;
    this.editedMidRead = false;
    this.filePath = null;
    this.origin = null;
    this.extracted = null;
    this.segments = [];
    this.currentIndex = 0;
    this.emit();
  }

  next(): void {
    if (this.segments.length === 0) return;
    if (this.currentIndex + 1 >= this.segments.length) {
      this.utteranceToken += 1;
      this.engine.stop();
      this.state = 'completed';
      this.wordRange = null;
      this.emit();
      return;
    }
    this.currentIndex += 1;
    this.speakCurrent();
  }

  previous(): void {
    if (this.segments.length === 0) return;
    this.currentIndex = Math.max(0, this.currentIndex - 1);
    this.speakCurrent();
  }

  setRate(rate: number): void {
    this.rate = rate;
    if (this.state === 'playing' || this.state === 'starting') {
      this.speakCurrent();
    } else {
      this.emit();
    }
  }

  setVoice(preference: VoicePreference): void {
    this.voicePreference = { ...preference };
    this.activeVoice = resolveVoice(this.engine.getVoices(), this.voicePreference);
    if (this.state === 'playing' || this.state === 'starting') {
      this.speakCurrent();
    } else {
      this.emit();
    }
  }

  notifyNoteEdited(filePath: string): void {
    if (!this.filePath || this.filePath !== filePath) return;
    if (this.state !== 'playing' && this.state !== 'starting' && this.state !== 'paused') return;

    this.utteranceToken += 1;
    this.engine.stop();
    this.state = 'idle';
    this.wordRange = null;
    this.editedMidRead = true;
    this.emit();
  }

  dismissEditNotice(): void {
    if (!this.editedMidRead) return;
    this.editedMidRead = false;
    this.filePath = null;
    this.origin = null;
    this.extracted = null;
    this.segments = [];
    this.emit();
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
  }

  private speakCurrent(): void {
    const segment = this.segments[this.currentIndex];
    if (!segment) {
      this.state = 'completed';
      this.wordRange = null;
      this.emit();
      return;
    }

    const activeSession = this.sessionId;
    this.utteranceToken += 1;
    const activeToken = this.utteranceToken;

    this.state = 'starting';
    this.wordRange = null;
    this.errorMessage = null;
    this.editedMidRead = false;
    this.emit();

    const voice = resolveVoice(this.engine.getVoices(), this.voicePreference);
    this.activeVoice = voice;

    this.engine.speak(
      {
        text: segment.text,
        voiceId: voice?.id ?? null,
        lang: voice?.lang,
        rate: this.rate,
      },
      {
        onStart: () => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          this.state = 'playing';
          this.emit();
        },
        onBoundary: (kind, charIndex, charLength) => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          if (kind !== 'word' || !this.extracted) return;
          const length = charLength > 0 ? charLength : this.inferWordLength(segment.text, charIndex);
          if (length <= 0) return;
          const speechStart = segment.speechStart + charIndex;
          const speechEnd = speechStart + length;
          const mapped = mapSpeechRangeToSource(this.extracted, speechStart, speechEnd);
          if (mapped) {
            this.wordRange = mapped;
            this.emit();
          }
        },
        onPause: () => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          this.state = 'paused';
          this.emit();
        },
        onResume: () => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          this.state = 'playing';
          this.emit();
        },
        onEnd: () => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          if (this.currentIndex + 1 < this.segments.length) {
            this.currentIndex += 1;
            this.speakCurrent();
          } else {
            this.state = 'completed';
            this.wordRange = null;
            this.emit();
          }
        },
        onError: (code, message) => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          // Interrupted / canceled errors on active tokens can still occur if the OS preempts speech
          if (code === 'interrupted' || code === 'canceled') {
            this.state = 'idle';
            this.wordRange = null;
            this.emit();
            return;
          }
          this.state = 'error';
          this.wordRange = null;
          this.errorMessage = message;
          this.emit();
        },
      },
    );
  }

  private isCurrent(sessionId: number, token: number): boolean {
    return this.sessionId === sessionId && this.utteranceToken === token;
  }

  private inferWordLength(text: string, start: number): number {
    if (start < 0 || start >= text.length) return 0;
    let end = start;
    while (end < text.length && !/\s/.test(text[end])) end += 1;
    return end - start;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}
