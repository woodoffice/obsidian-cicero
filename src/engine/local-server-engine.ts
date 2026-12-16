import { requestUrl } from 'obsidian';
import {
  LOCAL_SERVER_UNAVAILABLE_MESSAGE,
  LOCAL_VOICE_PREFIX,
  isLoopbackUrl,
  toLocalVoiceInfo,
} from './local-voices';
import { EngineCapabilities, SpeakCallbacks, SpeakRequest, SpeechEngine, VoiceInfo } from './types';

export { LOCAL_VOICE_PREFIX, isLoopbackUrl };

interface Playback {
  audio: HTMLAudioElement;
  url: string;
}

/**
 * Speaks through a voice service running on this computer (Kokoro, OpenAI-style API).
 * Desktop only. No word boundaries, so highlighting is by sentence.
 */
export class LocalServerEngine implements SpeechEngine {
  readonly id = 'local-server';
  readonly capabilities: EngineCapabilities = {
    supportsPause: true,
    supportsWordBoundary: false,
    isLocalOnly: true,
  };

  private baseUrl: string;
  private voices: VoiceInfo[] = [];
  private readonly listeners = new Set<(voices: VoiceInfo[]) => void>();
  private readonly cache = new Map<string, Promise<ArrayBuffer>>();
  private playback: Playback | null = null;
  private token = 0;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  setBaseUrl(baseUrl: string): void {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.cache.clear();
  }

  isAvailable(): boolean {
    return isLoopbackUrl(this.baseUrl);
  }

  getVoices(): VoiceInfo[] {
    return this.voices;
  }

  refreshVoices(): VoiceInfo[] {
    void this.loadVoices();
    return this.voices;
  }

  /** Fetches the voice list; listeners are told when it changes. */
  async loadVoices(): Promise<VoiceInfo[]> {
    let next: VoiceInfo[] = [];
    if (this.isAvailable()) {
      try {
        const response = await requestUrl({ url: `${this.baseUrl}/v1/audio/voices`, throw: false });
        const ids = (response.status === 200 ? (response.json as { voices?: unknown }).voices : []) ?? [];
        if (Array.isArray(ids)) {
          next = ids
            .filter((id): id is string => typeof id === 'string')
            .map(toLocalVoiceInfo)
            .filter((v): v is VoiceInfo => v !== null);
        }
      } catch {
        next = [];
      }
    }
    const changed = next.map(v => v.id).join() !== this.voices.map(v => v.id).join();
    this.voices = next;
    if (changed) {
      for (const listener of this.listeners) listener(next);
    }
    return next;
  }

  speak(request: SpeakRequest, callbacks: SpeakCallbacks): void {
    this.stop();
    const token = this.token;
    const voice = this.voices.find(v => v.id === request.voiceId);
    if (!voice || !this.isAvailable()) {
      callbacks.onError('no-local-voice', LOCAL_SERVER_UNAVAILABLE_MESSAGE);
      return;
    }

    this.fetchAudio(request.text, voice.id)
      .then(buffer => {
        if (token !== this.token) return;
        const url = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
        const audio = new Audio(url);
        audio.preservesPitch = true;
        audio.playbackRate = clampRate(request.rate);
        this.playback = { audio, url };
        audio.onplay = () => {
          if (token === this.token) callbacks.onStart();
        };
        audio.onended = () => {
          if (token !== this.token) return;
          this.release();
          callbacks.onEnd();
        };
        audio.onerror = () => {
          if (token !== this.token) return;
          this.release();
          callbacks.onError('audio-error', 'Could not play the local voice.');
        };
        void audio.play().catch(() => {
          if (token === this.token) callbacks.onError('audio-error', 'Could not play the local voice.');
        });
      })
      .catch(() => {
        this.cache.delete(cacheKey(request.text, voice.id));
        if (token === this.token) callbacks.onError('local-server-unavailable', LOCAL_SERVER_UNAVAILABLE_MESSAGE);
      });
  }

  /** Starts generating the next sentence so it is ready when the current one ends. */
  prefetch(request: SpeakRequest): void {
    if (this.voices.some(v => v.id === request.voiceId)) {
      void this.fetchAudio(request.text, request.voiceId).catch(() => {
        this.cache.delete(cacheKey(request.text, request.voiceId));
      });
    }
  }

  pause(): void {
    this.playback?.audio.pause();
  }

  resume(): void {
    void this.playback?.audio.play();
  }

  stop(): void {
    this.token += 1;
    this.release();
  }

  onVoicesChanged(listener: (voices: VoiceInfo[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.stop();
    this.cache.clear();
    this.listeners.clear();
  }

  private fetchAudio(text: string, voiceId: string): Promise<ArrayBuffer> {
    const key = cacheKey(text, voiceId);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const pending = requestUrl({
      url: `${this.baseUrl}/v1/audio/speech`,
      method: 'POST',
      contentType: 'application/json',
      body: JSON.stringify({ input: text, voice: voiceId.slice(LOCAL_VOICE_PREFIX.length), speed: 1 }),
    }).then(response => response.arrayBuffer);
    this.cache.set(key, pending);
    // Keep the cache small: only the current and next sentences matter.
    while (this.cache.size > 8) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
    return pending;
  }

  private release(): void {
    if (!this.playback) return;
    const { audio, url } = this.playback;
    this.playback = null;
    audio.onplay = null;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    URL.revokeObjectURL(url);
  }
}

function cacheKey(text: string, voiceId: string): string {
  return `${voiceId}\u0000${text}`;
}

function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(0.5, Math.min(3.0, rate));
}
