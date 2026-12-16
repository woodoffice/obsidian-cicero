import { describe, expect, it } from 'vitest';
import { VoiceInfo } from '../src/engine/types';
import {
  DEFAULT_SETTINGS,
  buildLanguageOptions,
  formatVoiceDisplayName,
  getPreviewSampleForLanguage,
  migrateSettings,
  normalizeSpeed,
} from '../src/settings-helpers';

describe('settings migration and helpers', () => {
  it('returns positively framed defaults for new installations', () => {
    const settings = migrateSettings(null);
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings.readHeadings).toBe(true);
    expect(settings.readProperties).toBe(false);
    expect(settings.readCode).toBe(false);
    expect(settings.readTables).toBe(false);
    expect(settings.speed).toBe(1.0);
  });

  it('migrates legacy skip* preferences by inverting them and preserves explicit read* values', () => {
    const migrated = migrateSettings({
      skipFrontmatter: false,
      skipCode: false,
      skipTables: true,
      readHeadings: false,
      speed: 1.65,
    });

    expect(migrated.readProperties).toBe(true);
    expect(migrated.readCode).toBe(true);
    expect(migrated.readTables).toBe(false);
    expect(migrated.readHeadings).toBe(false);
    expect(migrated.speed).toBe(1.5);
  });

  it('normalizes arbitrary speed values to the nearest discrete option', () => {
    expect(normalizeSpeed(0.4)).toBe(0.5);
    expect(normalizeSpeed(1.1)).toBe(1.0);
    expect(normalizeSpeed(1.3)).toBe(1.25);
    expect(normalizeSpeed(2.8)).toBe(3.0);
    expect(normalizeSpeed(Number.NaN)).toBe(1.0);
  });

  it('builds readable language options and voice display names', () => {
    const voices: VoiceInfo[] = [
      { id: 'Serena (Premium)', name: 'Serena (Premium)', lang: 'en-GB', localService: true, isDefault: false, quality: 'premium' },
      { id: 'Ava (Premium)', name: 'Ava (Premium)', lang: 'en-US', localService: true, isDefault: false, quality: 'premium' },
      { id: 'Alva', name: 'Alva', lang: 'sv-SE', localService: true, isDefault: false, quality: 'unknown' },
      { id: 'Daniel (Enhanced)', name: 'Daniel (Enhanced)', lang: 'en-GB', localService: true, isDefault: false, quality: 'enhanced' },
      { id: 'Eddy', name: 'Eddy (English (United States))', lang: 'en-US', localService: true, isDefault: false, quality: 'unknown' },
    ];

    const languages = buildLanguageOptions(voices);
    expect(languages).toEqual([
      { code: 'en', label: 'English' },
      { code: 'sv', label: 'Swedish' },
    ]);

    expect(formatVoiceDisplayName(voices[0])).toBe('Serena — Premium');
    expect(formatVoiceDisplayName(voices[3])).toBe('Daniel — Enhanced');
    expect(formatVoiceDisplayName(voices[2])).toBe('Alva');
    expect(formatVoiceDisplayName(voices[4])).toBe('Eddy');
    expect(formatVoiceDisplayName(voices[1], true)).toBe('Ava (US) — Premium');
    expect(formatVoiceDisplayName(voices[3], true)).toBe('Daniel (UK) — Enhanced');
  });

  it('provides literary preview text for English and localized fallbacks', () => {
    expect(getPreviewSampleForLanguage('en-GB')).toBe(
      'There is a pleasure in the pathless woods, there is a rapture on the lonely shore.',
    );
    expect(getPreviewSampleForLanguage('sv-SE')).toContain('skogarna');
    expect(getPreviewSampleForLanguage('xx-XX')).toBe(
      'There is a pleasure in the pathless woods, there is a rapture on the lonely shore.',
    );
  });
});
