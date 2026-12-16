import {
  EngineCapabilities,
  SpeakCallbacks,
  SpeakRequest,
  SpeechEngine,
  VoiceInfo,
  classifyVoiceQuality,
  sortVoices,
} from './types';

export const NO_LOCAL_VOICE_MESSAGE =
  'No on-device voice for this language. Download one in your device settings, then refresh voices in Cicero settings.';

export class WebSpeechEngine implements SpeechEngine {
  readonly id = 'web-speech';
  readonly capabilities: EngineCapabilities = {
    supportsPause: true,
    supportsWordBoundary: true,
    isLocalOnly: true,
  };

  private readonly listeners = new Set<(voices: VoiceInfo[]) => void>();
  private rawVoices: SpeechSynthesisVoice[] = [];
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private readonly handleVoicesChanged = (): void => {
    this.refreshVoices();
  };

  constructor() {
    const synth = this.getSynth();
    if (synth) {
      this.rawVoices = filterLocalVoices(synth.getVoices());
      synth.addEventListener('voiceschanged', this.handleVoicesChanged);
    }
  }

  isAvailable(): boolean {
    return this.getSynth() !== null && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  getVoices(): VoiceInfo[] {
    if (this.rawVoices.length === 0) {
      this.refreshVoices();
    }
    return sortVoices(this.rawVoices.map(toVoiceInfo));
  }

  /** Re-reads the system list and notifies listeners when it changed. */
  refreshVoices(): VoiceInfo[] {
    const synth = this.getSynth();
    const before = signature(this.rawVoices);
    this.rawVoices = synth ? filterLocalVoices(synth.getVoices()) : [];
    const updated = sortVoices(this.rawVoices.map(toVoiceInfo));
    if (signature(this.rawVoices) !== before) {
      for (const listener of this.listeners) {
        listener(updated);
      }
    }
    return updated;
  }

  speak(request: SpeakRequest, callbacks: SpeakCallbacks): void {
    const synth = this.getSynth();
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      callbacks.onError('unavailable', 'System speech is not available on this device.');
      return;
    }

    // Chromium/Electron stays paused after cancel() if previously paused; resume() clears that state.
    this.activeUtterance = null;
    synth.cancel();
    synth.resume();

    if (this.rawVoices.length === 0) {
      this.rawVoices = filterLocalVoices(synth.getVoices());
    }
    // Privacy: only ever speak with an explicitly chosen, verified local voice.
    // Leaving utterance.voice unset lets the platform pick, which may be remote.
    const match = this.rawVoices.find(v => v.voiceURI === request.voiceId && v.localService);
    if (!match) {
      callbacks.onError('no-local-voice', NO_LOCAL_VOICE_MESSAGE);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(request.text);
    utterance.rate = clampRate(request.rate);
    utterance.voice = match;
    utterance.lang = match.lang;

    this.activeUtterance = utterance;

    utterance.onstart = () => {
      if (this.activeUtterance !== utterance) return;
      callbacks.onStart();
    };

    utterance.onboundary = event => {
      if (this.activeUtterance !== utterance) return;
      const kind = event.name === 'word' || event.name === 'sentence' ? event.name : 'other';
      callbacks.onBoundary(kind, event.charIndex, event.charLength ?? 0);
    };

    utterance.onpause = () => {
      if (this.activeUtterance !== utterance) return;
      callbacks.onPause();
    };

    utterance.onresume = () => {
      if (this.activeUtterance !== utterance) return;
      callbacks.onResume();
    };

    utterance.onend = () => {
      if (this.activeUtterance !== utterance) return;
      this.activeUtterance = null;
      callbacks.onEnd();
    };

    utterance.onerror = event => {
      if (this.activeUtterance !== utterance) return;
      this.activeUtterance = null;
      callbacks.onError(event.error, `Speech synthesis error: ${event.error}`);
    };

    synth.speak(utterance);
  }

  pause(): void {
    this.getSynth()?.pause();
  }

  resume(): void {
    this.getSynth()?.resume();
  }

  stop(): void {
    this.activeUtterance = null;
    const synth = this.getSynth();
    if (synth) {
      synth.cancel();
      synth.resume();
    }
  }

  onVoicesChanged(listener: (voices: VoiceInfo[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
    const synth = this.getSynth();
    if (synth) {
      synth.removeEventListener('voiceschanged', this.handleVoicesChanged);
    }
  }

  private getSynth(): SpeechSynthesis | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return null;
    }
    return window.speechSynthesis;
  }
}

function signature(voices: SpeechSynthesisVoice[]): string {
  return voices.map(v => v.voiceURI).join('\u0000');
}

function filterLocalVoices(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return voices.filter(v => v.localService);
}

function toVoiceInfo(voice: SpeechSynthesisVoice): VoiceInfo {
  return {
    id: voice.voiceURI,
    name: voice.name,
    lang: voice.lang,
    localService: voice.localService,
    isDefault: voice.default,
    quality: classifyVoiceQuality(voice.name),
  };
}

function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(0.5, Math.min(3.0, rate));
}
