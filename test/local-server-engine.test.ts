import { describe, expect, it } from 'vitest';
import { isLoopbackUrl, toLocalVoiceInfo } from '../src/engine/local-voices';

describe('local voice service', () => {
  it('accepts only loopback http addresses', () => {
    expect(isLoopbackUrl('http://127.0.0.1:8880')).toBe(true);
    expect(isLoopbackUrl('http://localhost:8880/')).toBe(true);
    expect(isLoopbackUrl('http://192.168.1.4:8880')).toBe(false);
    expect(isLoopbackUrl('https://api.example.com')).toBe(false);
    expect(isLoopbackUrl('http://127.0.0.1.example.com')).toBe(false);
    expect(isLoopbackUrl('not a url')).toBe(false);
  });

  it('maps Kokoro voice ids to language and name', () => {
    expect(toLocalVoiceInfo('bf_emma')).toMatchObject({
      id: 'local:bf_emma', name: 'Emma', lang: 'en-GB', localService: true, source: 'local-server', quality: 'unknown',
    });
    expect(toLocalVoiceInfo('af_heart')?.lang).toBe('en-US');
    expect(toLocalVoiceInfo('xx_bad')).toBeNull();
    expect(toLocalVoiceInfo('bf_emma; rm -rf')).toBeNull();
  });
});
