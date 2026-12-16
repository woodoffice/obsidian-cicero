import { VoiceInfo } from './types';

/** Voice ids from this engine start with this prefix. */
export const LOCAL_VOICE_PREFIX = 'local:';

export const LOCAL_SERVER_UNAVAILABLE_MESSAGE =
  'The local voice service is not running. Start it, or choose an Apple voice in Cicero settings.';

const VOICE_LANGS: Record<string, string> = {
  a: 'en-US',
  b: 'en-GB',
  e: 'es-ES',
  f: 'fr-FR',
  h: 'hi-IN',
  i: 'it-IT',
  j: 'ja-JP',
  p: 'pt-BR',
  z: 'zh-CN',
};

/** Only loopback addresses are accepted, so note text can never leave the device. */
export function isLoopbackUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]')
    );
  } catch {
    return false;
  }
}

/** Kokoro voice ids look like `bf_emma`: language, gender, name. */
export function toLocalVoiceInfo(id: string): VoiceInfo | null {
  const match = /^([a-z])[fm]_([a-z0-9]+)$/i.exec(id);
  if (!match) return null;
  const lang = VOICE_LANGS[match[1].toLowerCase()];
  if (!lang) return null;
  const name = match[2].charAt(0).toUpperCase() + match[2].slice(1);
  return {
    id: `${LOCAL_VOICE_PREFIX}${id}`,
    name,
    lang,
    localService: true,
    isDefault: false,
    quality: 'unknown',
    source: 'local-server',
  };
}
