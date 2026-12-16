import { LOCAL_VOICE_PREFIX, LocalServerEngine } from './local-server-engine';
import { EngineCapabilities, SpeakCallbacks, SpeakRequest, SpeechEngine, VoiceInfo } from './types';

/**
 * System voices plus, when enabled, voices from a local voice service.
 * Each request goes to the engine that owns the chosen voice.
 */
export class CombinedEngine implements SpeechEngine {
  readonly id = 'combined';
  private localEnabled = false;
  private active: SpeechEngine;

  constructor(
    private readonly system: SpeechEngine,
    readonly local: LocalServerEngine,
  ) {
    this.active = system;
  }

  get capabilities(): EngineCapabilities {
    return this.system.capabilities;
  }

  setLocalEnabled(enabled: boolean): void {
    this.localEnabled = enabled;
    if (!enabled && this.active === this.local) this.local.stop();
    if (enabled) void this.local.loadVoices();
  }

  isAvailable(): boolean {
    return this.system.isAvailable() || (this.localEnabled && this.local.isAvailable());
  }

  getVoices(): VoiceInfo[] {
    const local = this.localEnabled ? this.local.getVoices() : [];
    return [...local, ...this.system.getVoices()];
  }

  refreshVoices(): VoiceInfo[] {
    if (this.localEnabled) this.local.refreshVoices();
    this.system.refreshVoices();
    return this.getVoices();
  }

  speak(request: SpeakRequest, callbacks: SpeakCallbacks): void {
    const next = this.engineFor(request.voiceId);
    if (next !== this.active) this.active.stop();
    this.active = next;
    next.speak(request, callbacks);
  }

  prefetch(request: SpeakRequest): void {
    this.engineFor(request.voiceId).prefetch?.(request);
  }

  pause(): void {
    this.active.pause();
  }

  resume(): void {
    this.active.resume();
  }

  stop(): void {
    this.system.stop();
    this.local.stop();
  }

  onVoicesChanged(listener: (voices: VoiceInfo[]) => void): () => void {
    const notify = (): void => listener(this.getVoices());
    const offSystem = this.system.onVoicesChanged(notify);
    const offLocal = this.local.onVoicesChanged(notify);
    return () => {
      offSystem();
      offLocal();
    };
  }

  dispose(): void {
    this.system.dispose();
    this.local.dispose();
  }

  private engineFor(voiceId: string): SpeechEngine {
    return this.localEnabled && voiceId.startsWith(LOCAL_VOICE_PREFIX) ? this.local : this.system;
  }
}
