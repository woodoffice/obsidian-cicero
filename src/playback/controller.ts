import { SpeechEngine, VoiceInfo, VoicePreference, resolveVoice } from '../engine/types';
import { ExtractedSpeech, SourceRange, mapSpeechRangeToSource } from '../text/markdown-extractor';
import { SpeechSegment } from '../text/segmenter';
import type { NarrationChunking } from '../settings-helpers';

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
  highlightValid: boolean;
  rate: number;
  activeVoice: VoiceInfo | null;
  errorMessage: string | null;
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

/**
 * How many sentences go into one utterance. Highlighting, controls and reading
 * position always stay sentence-based; only the speech request is grouped.
 */

const GROUP_MAX_SENTENCES = 3;
const GROUP_MAX_CHARS = 600;
const PARAGRAPH_MAX_CHARS = 1500;

export interface PlaybackControllerOptions {
  /** Locale used to pick a voice only when the user has not chosen one. */
  fallbackLocale?: string;
}

export type ReconcileResult = 'ignored' | 'reconciled' | 'paused' | 'stopped';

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
  private highlightValid = true;
  private needsRestartOnResume = false;
  private rate = 1.0;
  private voicePreference: VoicePreference = { voiceId: '', voiceName: '', voiceLang: '' };
  private activeVoice: VoiceInfo | null = null;
  private errorMessage: string | null = null;

  private chunking: NarrationChunking = 'sentence';
  private readonly fallbackLocale: string;

  constructor(engine: SpeechEngine, options: PlaybackControllerOptions = {}) {
    this.engine = engine;
    this.fallbackLocale = options.fallbackLocale ?? '';
  }

  setChunking(mode: NarrationChunking): void {
    this.chunking = mode;
  }

  getChunking(): NarrationChunking {
    return this.chunking;
  }

  private resolveActiveVoice(): VoiceInfo | null {
    return resolveVoice(this.engine.getVoices(), this.voicePreference, this.fallbackLocale);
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
      highlightValid: this.highlightValid,
      rate: this.rate,
      activeVoice: this.activeVoice,
      errorMessage: this.errorMessage,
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
    this.activeVoice = this.resolveActiveVoice();
    this.wordRange = null;
    this.highlightValid = true;
    this.needsRestartOnResume = false;
    this.errorMessage = null;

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
      this.utteranceToken += 1;
      this.engine.stop();
      this.needsRestartOnResume = true;
      this.state = 'paused';
      this.emit();
    }
  }

  resume(): void {
    if (this.state !== 'paused') return;
    if (this.needsRestartOnResume || !this.engine.capabilities.supportsPause) {
      this.needsRestartOnResume = false;
      this.speakCurrent();
      return;
    }
    this.state = 'playing';
    this.engine.resume();
    this.emit();
  }

  stop(): void {
    this.sessionId += 1;
    this.utteranceToken += 1;
    this.engine.stop();
    this.state = 'idle';
    this.wordRange = null;
    this.highlightValid = true;
    this.needsRestartOnResume = false;
    this.errorMessage = null;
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
      this.needsRestartOnResume = false;
      this.emit();
      return;
    }
    this.currentIndex += 1;
    if (this.state === 'paused') {
      this.utteranceToken += 1;
      this.engine.stop();
      this.wordRange = null;
      this.highlightValid = true;
      this.needsRestartOnResume = true;
      this.emit();
      return;
    }
    this.speakCurrent();
  }

  previous(): void {
    if (this.segments.length === 0) return;
    this.currentIndex = Math.max(0, this.currentIndex - 1);
    if (this.state === 'paused') {
      this.utteranceToken += 1;
      this.engine.stop();
      this.wordRange = null;
      this.highlightValid = true;
      this.needsRestartOnResume = true;
      this.emit();
      return;
    }
    this.speakCurrent();
  }

  repeat(): void {
    if (this.segments.length === 0) return;
    this.speakCurrent();
  }

  setRate(rate: number): void {
    this.rate = rate;
    if (this.state === 'playing' || this.state === 'starting') {
      this.speakCurrent();
    } else if (this.state === 'paused') {
      // Do not unexpectedly resume paused playback; apply new rate when user presses play.
      this.utteranceToken += 1;
      this.engine.stop();
      this.needsRestartOnResume = true;
      this.emit();
    } else {
      this.emit();
    }
  }

  setVoice(preference: VoicePreference): void {
    this.voicePreference = { ...preference };
    this.activeVoice = this.resolveActiveVoice();
    if (this.state === 'playing' || this.state === 'starting') {
      this.speakCurrent();
    } else if (this.state === 'paused') {
      this.utteranceToken += 1;
      this.engine.stop();
      this.needsRestartOnResume = true;
      this.emit();
    } else {
      this.emit();
    }
  }

  /**
   * Reconciles a live document edit against the active reading session.
   * - If the current sentence still exists unchanged, shifts source offsets and continues safely.
   * - Otherwise pauses gracefully, clears invalid highlights, and positions at the nearest valid sentence
   *   so playback resumes cleanly when the user explicitly presses play.
   */
  reconcileEdit(
    filePath: string,
    nextExtracted: ExtractedSpeech,
    nextSegments: SpeechSegment[],
  ): ReconcileResult {
    if (!this.filePath || this.filePath !== filePath) return 'ignored';
    if (this.state !== 'playing' && this.state !== 'starting' && this.state !== 'paused') {
      return 'ignored';
    }

    if (nextSegments.length === 0) {
      this.stop();
      return 'stopped';
    }

    const oldSeg = this.segments[this.currentIndex];
    if (!oldSeg) {
      this.stop();
      return 'stopped';
    }

    const matchedIndex = findMatchingSegment(nextSegments, oldSeg, this.currentIndex);
    if (matchedIndex !== -1) {
      const matchedSeg = nextSegments[matchedIndex];
      const delta = matchedSeg.sourceStart - oldSeg.sourceStart;
      this.extracted = nextExtracted;
      this.segments = nextSegments;
      this.currentIndex = matchedIndex;
      this.highlightValid = true;
      if (this.wordRange) {
        this.wordRange = {
          from: Math.max(matchedSeg.sourceStart, this.wordRange.from + delta),
          to: Math.min(matchedSeg.sourceEnd, this.wordRange.to + delta),
        };
      }
      this.emit();
      return 'reconciled';
    }

    // Current sentence was edited or removed: pause gracefully and clear invalid highlights.
    this.utteranceToken += 1;
    this.engine.stop();
    this.extracted = nextExtracted;
    this.segments = nextSegments;
    const nearestIdx = nextSegments.findIndex(seg => seg.sourceEnd > oldSeg.sourceStart);
    this.currentIndex = nearestIdx === -1 ? nextSegments.length - 1 : nearestIdx;
    this.wordRange = null;
    this.highlightValid = false;
    this.needsRestartOnResume = true;
    this.state = 'paused';
    this.emit();
    return 'paused';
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
    this.highlightValid = true;
    this.needsRestartOnResume = false;
    this.errorMessage = null;
    this.emit();

    const voice = this.resolveActiveVoice();
    this.activeVoice = voice;

    const chunkStart = this.currentIndex;
    const chunkEnd = this.findChunkEnd(chunkStart);
    const lastSegment = this.segments[chunkEnd];
    const chunkSpeechStart = segment.speechStart;
    const chunkText =
      chunkEnd === chunkStart || !this.extracted
        ? segment.text
        : this.extracted.text.slice(chunkSpeechStart, lastSegment.speechEnd);

    this.engine.speak(
      {
        text: chunkText,
        voiceId: voice?.id ?? '',
        rate: this.rate,
      },
      {
        onStart: () => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          this.state = 'playing';
          this.emit();
          this.prefetchAfter(chunkEnd, voice?.id ?? '');
        },
        onBoundary: (kind, charIndex, charLength) => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          if (kind !== 'word' || !this.extracted) return;
          const length = charLength > 0 ? charLength : this.inferWordLength(chunkText, charIndex);
          if (length <= 0) return;
          const speechStart = chunkSpeechStart + charIndex;
          const speechEnd = speechStart + length;
          // Within a grouped utterance, move the sentence highlight with the spoken word.
          let sentence = chunkStart;
          for (let i = chunkEnd; i > chunkStart; i -= 1) {
            if (speechStart >= this.segments[i].speechStart) {
              sentence = i;
              break;
            }
          }
          this.currentIndex = sentence;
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
          if (chunkEnd + 1 < this.segments.length) {
            this.currentIndex = chunkEnd + 1;
            this.speakCurrent();
          } else {
            this.state = 'completed';
            this.wordRange = null;
            this.emit();
          }
        },
        onError: (code, message) => {
          if (!this.isCurrent(activeSession, activeToken)) return;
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

  /** Lets engines that synthesise ahead (the local voice service) prepare the next two utterances. */
  private prefetchAfter(chunkEnd: number, voiceId: string): void {
    if (!this.engine.prefetch || !voiceId) return;
    let start = chunkEnd + 1;
    for (let ahead = 0; ahead < 2 && start < this.segments.length; ahead += 1) {
      const end = this.findChunkEnd(start);
      const text =
        end === start || !this.extracted
          ? this.segments[start].text
          : this.extracted.text.slice(this.segments[start].speechStart, this.segments[end].speechEnd);
      this.engine.prefetch({ text, voiceId, rate: this.rate });
      start = end + 1;
    }
  }

  /** Last sentence index of the utterance that starts at `start`. */
  private findChunkEnd(start: number): number {
    if (this.chunking === 'sentence' || !this.extracted) return start;
    const maxSentences = this.chunking === 'group' ? GROUP_MAX_SENTENCES : Number.POSITIVE_INFINITY;
    const maxChars = this.chunking === 'group' ? GROUP_MAX_CHARS : PARAGRAPH_MAX_CHARS;
    const text = this.extracted.text;
    const first = this.segments[start];
    let end = start;
    while (end + 1 < this.segments.length && end - start + 1 < maxSentences) {
      const next = this.segments[end + 1];
      // Block breaks (paragraphs, headings, list items) always end an utterance.
      if (text.slice(this.segments[end].speechEnd, next.speechStart).includes('\n')) break;
      if (next.speechEnd - first.speechStart > maxChars) break;
      end += 1;
    }
    return end;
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

function findMatchingSegment(
  nextSegments: SpeechSegment[],
  oldSeg: SpeechSegment,
  oldIndex: number,
): number {
  let bestIdx = -1;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let i = 0; i < nextSegments.length; i += 1) {
    if (nextSegments[i].text !== oldSeg.text) continue;
    const distance = Math.abs(i - oldIndex);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIdx = i;
    }
  }

  return bestIdx;
}
