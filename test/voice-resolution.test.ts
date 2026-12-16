import { describe, expect, it } from 'vitest';
import { VoiceInfo, classifyVoiceQuality, resolveVoice, sortVoices } from '../src/engine/types';

const SAMPLE_VOICES: VoiceInfo[] = [
  { id: 'Samantha', name: 'Samantha', lang: 'en-US', localService: true, isDefault: true, quality: 'unknown' },
  { id: 'Daniel (Enhanced)', name: 'Daniel (Enhanced)', lang: 'en-GB', localService: true, isDefault: false, quality: 'enhanced' },
  { id: 'Ava (Premium)', name: 'Ava (Premium)', lang: 'en-US', localService: true, isDefault: false, quality: 'premium' },
  { id: 'Thomas', name: 'Thomas', lang: 'fr-FR', localService: true, isDefault: false, quality: 'unknown' },
];

describe('voice resolution and sorting', () => {
  it('sorts Premium before Enhanced before Standard', () => {
    const sorted = sortVoices(SAMPLE_VOICES);
    expect(sorted.map(v => v.id)).toEqual([
      'Ava (Premium)',
      'Daniel (Enhanced)',
      'Daniel (Enhanced)' === sorted[1].id ? 'Samantha' : '',
      'Thomas',
    ]);
  });

  it('matches exact voiceId first', () => {
    const found = resolveVoice(SAMPLE_VOICES, {
      voiceId: 'Daniel (Enhanced)',
      voiceName: 'Samantha',
      voiceLang: 'en-US',
    });
    expect(found?.id).toBe('Daniel (Enhanced)');
  });

  it('falls back to name + lang when voiceId changed', () => {
    const found = resolveVoice(SAMPLE_VOICES, {
      voiceId: 'old-uri-that-no-longer-exists',
      voiceName: 'Thomas',
      voiceLang: 'fr-FR',
    });
    expect(found?.id).toBe('Thomas');
  });

  it('falls back to Premium voice in matching language when voice is missing', () => {
    const found = resolveVoice(SAMPLE_VOICES, {
      voiceId: 'Missing',
      voiceName: 'Missing',
      voiceLang: 'en-US',
    });
    expect(found?.id).toBe('Ava (Premium)');
  });

  it('defaults to highest-quality local voice when no preference is set', () => {
    const found = resolveVoice(SAMPLE_VOICES, { voiceId: '', voiceName: '', voiceLang: '' });
    expect(found?.id).toBe('Ava (Premium)');
  });
});

describe('privacy-safe voice selection', () => {
  const remote: VoiceInfo = {
    id: 'Cloud', name: 'Cloud', lang: 'sv-SE', localService: false, isDefault: false, quality: 'unknown',
  };

  it('never substitutes another language for a saved preference', () => {
    const found = resolveVoice(SAMPLE_VOICES, { voiceId: 'Alva', voiceName: 'Alva', voiceLang: 'sv-SE' });
    expect(found).toBeNull();
  });

  it('never substitutes another dialect for a saved preference', () => {
    const found = resolveVoice(SAMPLE_VOICES, { voiceId: 'Moira', voiceName: 'Moira', voiceLang: 'en-IE' });
    expect(found).toBeNull();
  });

  it('never returns a remote voice, even by exact id', () => {
    const found = resolveVoice([...SAMPLE_VOICES, remote], { voiceId: 'Cloud', voiceName: 'Cloud', voiceLang: 'sv-SE' });
    expect(found).toBeNull();
  });

  it('returns null when there are no local voices', () => {
    expect(resolveVoice([remote], { voiceId: '', voiceName: '', voiceLang: '' })).toBeNull();
  });

  it('uses the app locale before a preference exists', () => {
    const found = resolveVoice(SAMPLE_VOICES, { voiceId: '', voiceName: '', voiceLang: '' }, 'en-GB');
    expect(found?.id).toBe('Daniel (Enhanced)');
  });

  it('matches the app language when its dialect is missing', () => {
    const found = resolveVoice(SAMPLE_VOICES, { voiceId: '', voiceName: '', voiceLang: '' }, 'fr-CA');
    expect(found?.id).toBe('Thomas');
  });
});

describe('quality labels', () => {
  it('infers quality only from explicit name suffixes', () => {
    expect(classifyVoiceQuality('Ava (Premium)')).toBe('premium');
    expect(classifyVoiceQuality('Daniel (Enhanced)')).toBe('enhanced');
    expect(classifyVoiceQuality('Samantha')).toBe('unknown');
    expect(classifyVoiceQuality('Premium Voice')).toBe('unknown');
  });
});
