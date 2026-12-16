import { ExtractedSpeech, mapSpeechRangeToSource } from './markdown-extractor';

export interface SpeechSegment {
  index: number;
  text: string;
  speechStart: number;
  speechEnd: number;
  sourceStart: number;
  sourceEnd: number;
}

export interface SegmentOptions {
  locale?: string;
  maxLength?: number;
  useFallbackOnly?: boolean;
}

interface RawSpan {
  start: number;
  end: number;
}

const DEFAULT_MAX_LENGTH = 280;

export function splitSentencesFallback(block: string, blockStart: number): RawSpan[] {
  const spans: RawSpan[] = [];
  let cursor = 0;

  for (let i = 0; i < block.length; i += 1) {
    const ch = block[i];
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '…') continue;

    // Consume trailing punctuation or closing quotes/parens
    let end = i + 1;
    while (end < block.length && /[.!?…"')\]”’]/.test(block[end])) {
      end += 1;
    }

    // Split if followed by whitespace or end-of-block
    if (end === block.length || /\s/.test(block[end])) {
      spans.push({ start: blockStart + cursor, end: blockStart + end });
      cursor = end;
      while (cursor < block.length && /\s/.test(block[cursor])) cursor += 1;
      i = cursor - 1;
    }
  }

  if (cursor < block.length) {
    spans.push({ start: blockStart + cursor, end: blockStart + block.length });
  }

  return spans;
}

function splitSentencesIntl(block: string, blockStart: number, locale?: string): RawSpan[] {
  const SegmenterCtor = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (!SegmenterCtor) {
    return splitSentencesFallback(block, blockStart);
  }
  const segmenter = new SegmenterCtor(locale, { granularity: 'sentence' });
  const spans: RawSpan[] = [];
  for (const part of segmenter.segment(block)) {
    spans.push({
      start: blockStart + part.index,
      end: blockStart + part.index + part.segment.length,
    });
  }
  return spans;
}

function splitLongSpan(text: string, span: RawSpan, maxLength: number): RawSpan[] {
  if (span.end - span.start <= maxLength) return [span];

  const result: RawSpan[] = [];
  let cursor = span.start;

  while (span.end - cursor > maxLength) {
    const windowEnd = cursor + maxLength;
    let splitAt = -1;

    // Prefer clause boundary (; : , — –) in the second half of the window
    const minClause = cursor + Math.floor(maxLength * 0.4);
    for (let i = windowEnd; i >= minClause; i -= 1) {
      const ch = text[i - 1];
      if (ch === ';' || ch === ':' || ch === ',' || ch === '—' || ch === '–') {
        splitAt = i;
        break;
      }
    }

    // Fallback to last whitespace before windowEnd
    if (splitAt === -1) {
      for (let i = windowEnd; i > cursor; i -= 1) {
        if (/\s/.test(text[i])) {
          splitAt = i;
          break;
        }
      }
    }

    if (splitAt === -1 || splitAt <= cursor) {
      splitAt = windowEnd;
    }

    result.push({ start: cursor, end: splitAt });
    cursor = splitAt;
    while (cursor < span.end && /\s/.test(text[cursor])) cursor += 1;
  }

  if (cursor < span.end) {
    result.push({ start: cursor, end: span.end });
  }

  return result;
}

export function segmentSpeech(
  extracted: ExtractedSpeech,
  options: SegmentOptions = {},
): SpeechSegment[] {
  const maxLength = options.maxLength ?? DEFAULT_MAX_LENGTH;
  const text = extracted.text;
  if (!text.trim()) return [];

  // Split by block breaks (\n) first so headings and list items are always separate sentences.
  const blocks: RawSpan[] = [];
  let blockStart = 0;
  for (let i = 0; i <= text.length; i += 1) {
    if (i === text.length || text[i] === '\n') {
      if (i > blockStart) {
        blocks.push({ start: blockStart, end: i });
      }
      blockStart = i + 1;
    }
  }

  const segments: SpeechSegment[] = [];

  for (const block of blocks) {
    const slice = text.slice(block.start, block.end);
    const rawSpans = options.useFallbackOnly
      ? splitSentencesFallback(slice, block.start)
      : splitSentencesIntl(slice, block.start, options.locale);

    for (const raw of rawSpans) {
      const boundedSpans = splitLongSpan(text, raw, maxLength);
      for (const bounded of boundedSpans) {
        let s = bounded.start;
        let e = bounded.end;
        while (s < e && /\s/.test(text[s])) s += 1;
        while (e > s && /\s/.test(text[e - 1])) e -= 1;
        if (s >= e) continue;

        const segmentText = text.slice(s, e);
        const mapped = mapSpeechRangeToSource(extracted, s, e);
        if (!mapped) continue;

        segments.push({
          index: segments.length,
          text: segmentText,
          speechStart: s,
          speechEnd: e,
          sourceStart: mapped.from,
          sourceEnd: mapped.to,
        });
      }
    }
  }

  return segments;
}
