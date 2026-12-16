import { describe, expect, it } from 'vitest';
import { DEFAULT_EXTRACTION_OPTIONS, extractSpeechFromMarkdown } from '../src/text/markdown-extractor';
import { segmentSpeech } from '../src/text/segmenter';

describe('segmentSpeech', () => {
  it('segments headings and sentences with accurate source offsets', () => {
    const md = '# Overview\n\nFirst sentence. Second sentence! Third question?';
    const extracted = extractSpeechFromMarkdown(md, DEFAULT_EXTRACTION_OPTIONS);
    const segments = segmentSpeech(extracted, { locale: 'en-US' });

    expect(segments.map(s => s.text)).toEqual([
      'Overview',
      'First sentence.',
      'Second sentence!',
      'Third question?',
    ]);

    for (const seg of segments) {
      expect(md.slice(seg.sourceStart, seg.sourceEnd)).toBe(seg.text);
    }
  });

  it('supports the fallback splitter when Intl.Segmenter is disabled', () => {
    const md = 'One. Two! Three?';
    const extracted = extractSpeechFromMarkdown(md, DEFAULT_EXTRACTION_OPTIONS);
    const segments = segmentSpeech(extracted, { useFallbackOnly: true });

    expect(segments.map(s => s.text)).toEqual(['One.', 'Two!', 'Three?']);
  });

  it('splits overly long run-on sentences into bounded utterances', () => {
    const longClause =
      'This is a long sentence without a period, designed to verify that Cicero never sends an unbounded block of text to the speech engine, and instead splits cleanly at clause boundaries when needed, keeping every utterance responsive and reliable';
    const extracted = extractSpeechFromMarkdown(longClause, DEFAULT_EXTRACTION_OPTIONS);
    const segments = segmentSpeech(extracted, { maxLength: 90 });

    expect(segments.length).toBeGreaterThan(2);
    for (const seg of segments) {
      expect(seg.text.length).toBeLessThanOrEqual(90);
    }
  });
});
