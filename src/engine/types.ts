export type VoiceQuality = 'premium' | 'enhanced' | 'unknown';

export interface VoiceInfo {
  id: string;
  name: string;
  lang: string;
  localService: boolean;
  isDefault: boolean;
  quality: VoiceQuality;
  /** Where the voice comes from. Apple and other system voices unless set. */
  source?: 'system' | 'local-server';
}

export interface VoicePreference {
  voiceId: string;
  voiceName: string;
  voiceLang: string;
}

export interface EngineCapabilities {
  supportsPause: boolean;
  supportsWordBoundary: boolean;
  isLocalOnly: boolean;
}

export interface SpeakRequest {
  text: string;
  /** Required: engines must refuse to speak without a verified local voice. */
  voiceId: string;
  rate: number;
}

export interface SpeakCallbacks {
  onStart: () => void;
  onBoundary: (kind: 'word' | 'sentence' | 'other', charIndex: number, charLength: number) => void;
  onPause: () => void;
  onResume: () => void;
  onEnd: () => void;
  onError: (code: string, message: string) => void;
}

export interface SpeechEngine {
  readonly id: string;
  readonly capabilities: EngineCapabilities;
  isAvailable(): boolean;
  getVoices(): VoiceInfo[];
  refreshVoices(): VoiceInfo[];
  speak(request: SpeakRequest, callbacks: SpeakCallbacks): void;
  /** Optional: prepare the next request so playback continues without a gap. */
  prefetch?(request: SpeakRequest): void;
  pause(): void;
  resume(): void;
  stop(): void;
  onVoicesChanged(listener: (voices: VoiceInfo[]) => void): () => void;
  dispose(): void;
}

/**
 * Quality is inferred only from an explicit "(Premium)" or "(Enhanced)" suffix in the
 * voice name. Anything else is unknown: Web Speech exposes no quality field.
 */
export function classifyVoiceQuality(name: string): VoiceQuality {
  if (/\(\s*premium\s*\)\s*$/i.test(name)) return 'premium';
  if (/\(\s*enhanced\s*\)\s*$/i.test(name)) return 'enhanced';
  return 'unknown';
}

const QUALITY_RANK: Record<VoiceQuality, number> = {
  premium: 0,
  enhanced: 1,
  unknown: 2,
};

export function sortVoices(voices: VoiceInfo[]): VoiceInfo[] {
  return [...voices].sort((a, b) => {
    if (a.localService !== b.localService) return a.localService ? -1 : 1;
    const qDiff = QUALITY_RANK[a.quality] - QUALITY_RANK[b.quality];
    if (qDiff !== 0) return qDiff;
    const langDiff = a.lang.localeCompare(b.lang);
    if (langDiff !== 0) return langDiff;
    return a.name.localeCompare(b.name);
  });
}

function sameLang(a: string, b: string): boolean {
  return a.replace('_', '-').toLowerCase() === b.replace('_', '-').toLowerCase();
}

function baseLang(tag: string): string {
  return tag.replace('_', '-').split('-')[0].toLowerCase();
}

/**
 * Picks a verified local voice, or null. Never returns a remote voice and never
 * substitutes another language or dialect for an explicit preference.
 *
 * - Saved voice: exact id, then exact name in the same dialect, then the best
 *   voice in the same dialect.
 * - No saved voice: the best voice for the app locale (or the system default
 *   voice's dialect), then the same language, then the system default voice.
 */
export function resolveVoice(
  voices: VoiceInfo[],
  preference: VoicePreference,
  fallbackLocale = '',
): VoiceInfo | null {
  const local = sortVoices(voices.filter(v => v.localService));
  if (local.length === 0) return null;

  const hasPreference = Boolean(preference.voiceId || preference.voiceName || preference.voiceLang);
  if (hasPreference) {
    if (preference.voiceId) {
      const byId = local.find(v => v.id === preference.voiceId);
      if (byId) return byId;
    }
    if (!preference.voiceLang) return null;
    if (preference.voiceName) {
      const lowerName = preference.voiceName.toLowerCase();
      const byName = local.find(
        v => v.name.toLowerCase() === lowerName && sameLang(v.lang, preference.voiceLang),
      );
      if (byName) return byName;
    }
    return local.find(v => sameLang(v.lang, preference.voiceLang)) ?? null;
  }

  const systemDefault = local.find(v => v.isDefault) ?? null;
  const locale = fallbackLocale || systemDefault?.lang || '';
  if (locale) {
    const byDialect = local.find(v => sameLang(v.lang, locale));
    if (byDialect) return byDialect;
    const byBase = local.find(v => baseLang(v.lang) === baseLang(locale));
    if (byBase) return byBase;
  }
  return systemDefault;
}
