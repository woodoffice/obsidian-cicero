export type VoiceQuality = 'premium' | 'enhanced' | 'standard';

export interface VoiceInfo {
  id: string;
  name: string;
  lang: string;
  localService: boolean;
  isDefault: boolean;
  quality: VoiceQuality;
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
  voiceId: string | null;
  lang?: string;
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
  pause(): void;
  resume(): void;
  stop(): void;
  onVoicesChanged(listener: (voices: VoiceInfo[]) => void): () => void;
  dispose(): void;
}

export function classifyVoiceQuality(name: string, id: string): VoiceQuality {
  const combined = `${name} ${id}`;
  if (/\bpremium\b/i.test(combined)) return 'premium';
  if (/\benhanced\b/i.test(combined)) return 'enhanced';
  return 'standard';
}

const QUALITY_RANK: Record<VoiceQuality, number> = {
  premium: 0,
  enhanced: 1,
  standard: 2,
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

export function resolveVoice(voices: VoiceInfo[], preference: VoicePreference): VoiceInfo | null {
  if (voices.length === 0) return null;

  // 1. Exact persisted voice ID (voiceURI)
  if (preference.voiceId) {
    const byId = voices.find(v => v.id === preference.voiceId);
    if (byId) return byId;
  }

  // 2. Exact name + language fallback
  if (preference.voiceName && preference.voiceLang) {
    const lowerName = preference.voiceName.toLowerCase();
    const lowerLang = preference.voiceLang.toLowerCase();
    const byNameLang = voices.find(
      v => v.name.toLowerCase() === lowerName && v.lang.toLowerCase() === lowerLang,
    );
    if (byNameLang) return byNameLang;
  }

  // 3. Name-only fallback
  if (preference.voiceName) {
    const lowerName = preference.voiceName.toLowerCase();
    const byName = voices.find(v => v.name.toLowerCase() === lowerName);
    if (byName) return byName;
  }

  // 4. Language fallback (preferring Premium/Enhanced)
  if (preference.voiceLang) {
    const sorted = sortVoices(voices);
    const exactLang = preference.voiceLang.toLowerCase();
    const baseLang = exactLang.split('-')[0];
    const byExactLang = sorted.find(v => v.lang.toLowerCase() === exactLang);
    if (byExactLang) return byExactLang;
    const byBaseLang = sorted.find(v => v.lang.toLowerCase().startsWith(`${baseLang}-`) || v.lang.toLowerCase() === baseLang);
    if (byBaseLang) return byBaseLang;
  }

  // 5. Default fallback: prefer local Premium/Enhanced English, then system default, then first voice
  const sorted = sortVoices(voices);
  const topLocal = sorted.find(v => v.localService && (v.quality === 'premium' || v.quality === 'enhanced'));
  if (topLocal) return topLocal;

  const sysDefault = voices.find(v => v.isDefault);
  if (sysDefault) return sysDefault;

  return sorted[0];
}
