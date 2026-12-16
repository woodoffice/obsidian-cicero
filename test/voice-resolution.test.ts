import { describe, expect, it } from 'vitest';
import { VoiceInfo, resolveVoice, sortVoices } from '../src/engine/types';

const SAMPLE_VOICES: VoiceInfo[] = [
  { id: 'Samantha', name: 'Samantha', lang: 'en-US', localService: true, isDefault: true, quality: 'standard' },
  { id: 'Daniel (Enhanced)', name: 'Daniel (Enhanced)', lang: 'en-GB', localService: true, isDefault: false, quality: 'enhanced' },
  { id: 'Ava (Premium)', name: 'Ava (Premium)', lang: 'en-US', localService: true, isDefault: false, quality: 'premium' },
  { id: 'Thomas', name: 'Thomas', lang: 'fr-FR', localService: true, isDefault: false, quality: 'standard' },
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
