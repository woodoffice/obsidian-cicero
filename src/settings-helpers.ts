import { VoiceInfo } from './engine/types';

export const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0] as const;

export function formatSpeed(rate: number): string {
  const rounded = Math.round(rate * 100) / 100;
  if (Number.isInteger(rounded)) return `${rounded.toFixed(1)}×`;
  return `${rounded}×`;
}

export type HighlightStyle = 'sentence-word' | 'sentence' | 'off';

/** Sentences per utterance. Not shown in settings; see docs/FEASIBILITY.md. */
export type NarrationChunking = 'sentence' | 'group' | 'paragraph';
export const NARRATION_CHUNKING_OPTIONS: NarrationChunking[] = ['sentence', 'group', 'paragraph'];

export interface CiceroSettings {
  voiceId: string;
  voiceName: string;
  voiceLang: string;
  speed: number;
  highlightStyle: HighlightStyle;
  followText: boolean;
  readHeadings: boolean;
  readProperties: boolean;
  readCode: boolean;
  readTables: boolean;
  narrationChunking: NarrationChunking;
  /** Desktop only: also offer voices from a voice service on this computer. */
  localVoices: boolean;
  localServerUrl: string;
  /** Enables developer commands, such as comparing narration chunking. Set by hand in data.json. */
  devTools: boolean;
}

export interface LegacyCiceroSettings extends Partial<CiceroSettings> {
  skipFrontmatter?: boolean;
  skipCode?: boolean;
  skipTables?: boolean;
}

export const DEFAULT_SETTINGS: CiceroSettings = {
  voiceId: '',
  voiceName: '',
  voiceLang: '',
  speed: 1.0,
  highlightStyle: 'sentence-word',
  followText: true,
  readHeadings: true,
  readProperties: false,
  readCode: false,
  readTables: false,
  narrationChunking: 'sentence',
  localVoices: false,
  localServerUrl: 'http://127.0.0.1:8880',
  devTools: false,
};

export function normalizeSpeed(rate: unknown): number {
  if (typeof rate !== 'number' || !Number.isFinite(rate)) {
    return DEFAULT_SETTINGS.speed;
  }
  let best: number = SPEED_OPTIONS[0];
  let bestDiff = Math.abs(rate - best);
  for (const option of SPEED_OPTIONS) {
    const diff = Math.abs(rate - option);
    if (diff < bestDiff) {
      best = option;
      bestDiff = diff;
    }
  }
  return best;
}

export function migrateSettings(saved: LegacyCiceroSettings | null | undefined): CiceroSettings {
  if (!saved || typeof saved !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }

  const readProperties =
    typeof saved.readProperties === 'boolean'
      ? saved.readProperties
      : typeof saved.skipFrontmatter === 'boolean'
        ? !saved.skipFrontmatter
        : DEFAULT_SETTINGS.readProperties;

  const readCode =
    typeof saved.readCode === 'boolean'
      ? saved.readCode
      : typeof saved.skipCode === 'boolean'
        ? !saved.skipCode
        : DEFAULT_SETTINGS.readCode;

  const readTables =
    typeof saved.readTables === 'boolean'
      ? saved.readTables
      : typeof saved.skipTables === 'boolean'
        ? !saved.skipTables
        : DEFAULT_SETTINGS.readTables;

  const readHeadings =
    typeof saved.readHeadings === 'boolean' ? saved.readHeadings : DEFAULT_SETTINGS.readHeadings;

  const highlightStyle: HighlightStyle =
    saved.highlightStyle === 'sentence-word' ||
    saved.highlightStyle === 'sentence' ||
    saved.highlightStyle === 'off'
      ? saved.highlightStyle
      : DEFAULT_SETTINGS.highlightStyle;

  return {
    voiceId: typeof saved.voiceId === 'string' ? saved.voiceId : DEFAULT_SETTINGS.voiceId,
    voiceName: typeof saved.voiceName === 'string' ? saved.voiceName : DEFAULT_SETTINGS.voiceName,
    voiceLang: typeof saved.voiceLang === 'string' ? saved.voiceLang : DEFAULT_SETTINGS.voiceLang,
    speed: normalizeSpeed(saved.speed),
    highlightStyle,
    followText: typeof saved.followText === 'boolean' ? saved.followText : DEFAULT_SETTINGS.followText,
    readHeadings,
    readProperties,
    readCode,
    readTables,
    narrationChunking: NARRATION_CHUNKING_OPTIONS.includes(saved.narrationChunking as NarrationChunking)
      ? (saved.narrationChunking as NarrationChunking)
      : DEFAULT_SETTINGS.narrationChunking,
    localVoices: saved.localVoices === true,
    localServerUrl:
      typeof saved.localServerUrl === 'string' && saved.localServerUrl
        ? saved.localServerUrl
        : DEFAULT_SETTINGS.localServerUrl,
    devTools: saved.devTools === true,
  };
}

const REGION_SHORT_NAMES: Record<string, string> = {
  GB: 'UK',
  US: 'US',
  AU: 'Australia',
  CA: 'Canada',
  IE: 'Ireland',
  IN: 'India',
  ZA: 'South Africa',
  NZ: 'New Zealand',
  FR: 'France',
  ES: 'Spain',
  MX: 'Mexico',
  BR: 'Brazil',
  PT: 'Portugal',
  CN: 'China',
  TW: 'Taiwan',
  HK: 'Hong Kong',
  DE: 'Germany',
  AT: 'Austria',
  CH: 'Switzerland',
  BE: 'Belgium',
  NL: 'Netherlands',
};

export interface LanguageOption {
  code: string;
  label: string;
}

export function formatLanguageLabel(tag: string, allTags: string[]): string {
  const normalized = tag.replace('_', '-');
  const [baseRaw, regionRaw] = normalized.split('-');
  const base = (baseRaw ?? normalized).toLowerCase();
  const region = regionRaw ? regionRaw.toUpperCase() : '';

  let langName = base.toUpperCase();
  try {
    const displayNames = new Intl.DisplayNames(['en'], { type: 'language' });
    const resolved = displayNames.of(base);
    if (resolved) {
      langName = resolved.charAt(0).toUpperCase() + resolved.slice(1);
    }
  } catch {
    // Fallback to raw language code
  }

  // Only include region if this base language has multiple dialects in the voice list (or English)
  const siblingRegions = new Set(
    allTags
      .map(t => t.replace('_', '-').split('-'))
      .filter(([b]) => (b ?? '').toLowerCase() === base)
      .map(([, r]) => (r ?? '').toUpperCase())
      .filter(Boolean),
  );

  if (region && (siblingRegions.size > 1 || base === 'en')) {
    let regionName = REGION_SHORT_NAMES[region];
    if (!regionName) {
      try {
        const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
        regionName = regionNames.of(region) ?? region;
      } catch {
        regionName = region;
      }
    }
    return `${langName} (${regionName})`;
  }

  return langName;
}

export function baseLanguage(tag: string): string {
  return tag.replace('_', '-').split('-')[0].toLowerCase();
}

/** One option per language. Dialects are shown on the voices themselves. */
export function buildLanguageOptions(voices: VoiceInfo[]): LanguageOption[] {
  const bases = [...new Set(voices.map(v => v.lang).filter(Boolean).map(baseLanguage))];
  const options = bases.map(code => ({ code, label: formatLanguageLabel(code, [code]) }));
  options.sort((a, b) => a.label.localeCompare(b.label));
  return options;
}

export function formatDialect(tag: string): string {
  const region = tag.replace('_', '-').split('-')[1]?.toUpperCase();
  if (!region) return '';
  if (REGION_SHORT_NAMES[region]) return REGION_SHORT_NAMES[region];
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(region) ?? region;
  } catch {
    return region;
  }
}

export function formatVoiceDisplayName(voice: VoiceInfo, showDialect = false): string {
  let clean = voice.name
    .replace(/\s*\((?:Premium|Enhanced)\)\s*/gi, ' ')
    .replace(/\s*\([^()]*\([^()]*\)[^()]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) clean = voice.name;
  const dialect = showDialect ? formatDialect(voice.lang) : '';
  if (dialect) clean = `${clean} (${dialect})`;

  if (voice.quality === 'premium') return `${clean} — Premium`;
  if (voice.quality === 'enhanced') return `${clean} — Enhanced`;
  return clean;
}

const PREVIEW_SAMPLES: Record<string, string> = {
  en: 'There is a pleasure in the pathless woods, there is a rapture on the lonely shore.',
  sv: 'Det finns en stillhet i de obanade skogarna och en ro vid den ödsliga stranden.',
  fr: 'Il est un plaisir dans les bois sans chemin, une extase sur le rivage solitaire.',
  de: 'Es liegt eine Freude in den pfadlosen Wäldern und eine Stille am einsamen Ufer.',
  es: 'Hay un placer en los bosques sin senderos y un sosiego en la orilla solitaria.',
  it: 'Vi è un piacere nei boschi senza sentiero e una quiete sulla riva solitaria.',
  pt: 'Há um prazer nos bosques sem caminhos e uma quietude na margem solitária.',
  nl: 'Er schuilt een vreugde in de ongebaande bossen en een stilte aan de eenzame kust.',
  da: 'Der er en glæde i de ubetrådte skove og en ro ved den ensomme kyst.',
  nb: 'Det finnes en glede i de ubanede skogene og en ro ved den ensomme kysten.',
  ja: '道なき森には喜びがあり、人けのない岸辺には静けさがある。',
};

export function getPreviewSampleForLanguage(langTag: string): string {
  const base = langTag.replace('_', '-').split('-')[0].toLowerCase();
  return PREVIEW_SAMPLES[base] ?? PREVIEW_SAMPLES.en;
}

/** The app's display language, used to pick a voice only before the user has chosen one. */
export function appLocale(): string {
  return typeof navigator !== 'undefined' && navigator.language ? navigator.language : '';
}
