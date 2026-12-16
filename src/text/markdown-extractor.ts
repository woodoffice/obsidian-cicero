export interface ExtractionOptions {
  skipFrontmatter: boolean;
  skipCode: boolean;
  skipTables: boolean;
  readHeadings: boolean;
  baseOffset?: number;
}

export interface SourceRange {
  from: number;
  to: number;
}

export interface ExtractedSpeech {
  text: string;
  /** Source start offset for each character in `text`, or -1 for synthetic separators. */
  sourceStarts: number[];
  /** Source end offset for each character in `text`, or -1 for synthetic separators. */
  sourceEnds: number[];
}

export const DEFAULT_EXTRACTION_OPTIONS: ExtractionOptions = {
  skipFrontmatter: true,
  skipCode: true,
  skipTables: true,
  readHeadings: true,
};

interface LineSlice {
  start: number;
  end: number;
  raw: string;
}

class SpeechBuilder {
  private readonly chars: string[] = [];
  private readonly starts: number[] = [];
  private readonly ends: number[] = [];
  private pendingSpace = false;
  private pendingBlockBreak = false;

  emitChar(ch: string, sourceStart: number, sourceEnd: number): void {
    if (ch === ' ' || ch === '\t') {
      if (this.chars.length > 0 && !this.pendingBlockBreak) {
        this.pendingSpace = true;
      }
      return;
    }

    if (this.pendingBlockBreak && this.chars.length > 0) {
      this.pushSynthetic('\n');
      this.pendingBlockBreak = false;
      this.pendingSpace = false;
    } else if (this.pendingSpace && this.chars.length > 0) {
      this.pushSynthetic(' ');
      this.pendingSpace = false;
    }

    this.chars.push(ch);
    this.starts.push(sourceStart);
    this.ends.push(sourceEnd);
  }

  emitBlockBreak(): void {
    if (this.chars.length > 0) {
      this.pendingBlockBreak = true;
      this.pendingSpace = false;
    }
  }

  emitSpace(): void {
    if (this.chars.length > 0 && !this.pendingBlockBreak) {
      this.pendingSpace = true;
    }
  }

  build(): ExtractedSpeech {
    return {
      text: this.chars.join(''),
      sourceStarts: this.starts,
      sourceEnds: this.ends,
    };
  }

  private pushSynthetic(ch: string): void {
    this.chars.push(ch);
    this.starts.push(-1);
    this.ends.push(-1);
  }
}

function splitLines(source: string): LineSlice[] {
  const lines: LineSlice[] = [];
  let start = 0;
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '\n') {
      const end = i > start && source[i - 1] === '\r' ? i - 1 : i;
      lines.push({ start, end, raw: source.slice(start, end) });
      start = i + 1;
    }
  }
  if (start <= source.length) {
    const end = source.length > start && source[source.length - 1] === '\r' ? source.length - 1 : source.length;
    lines.push({ start, end, raw: source.slice(start, end) });
  }
  return lines;
}

function isHorizontalRule(trimmed: string): boolean {
  if (trimmed.length < 3) return false;
  let marker = '';
  let count = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === ' ' || ch === '\t') continue;
    if (ch !== '-' && ch !== '*' && ch !== '_') return false;
    if (!marker) marker = ch;
    if (ch !== marker) return false;
    count += 1;
  }
  return count >= 3;
}

function isTableSeparatorLine(trimmed: string): boolean {
  if (!trimmed.includes('-')) return false;
  let hasDash = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '-') {
      hasDash = true;
    } else if (ch !== '|' && ch !== ':' && ch !== ' ' && ch !== '\t') {
      return false;
    }
  }
  return hasDash && (trimmed.includes('|') || trimmed.startsWith('---'));
}

function isReferenceLinkDefinition(trimmed: string): boolean {
  if (!trimmed.startsWith('[')) return false;
  const close = trimmed.indexOf(']:');
  if (close <= 1) return false;
  const rest = trimmed.slice(close + 2).trim();
  return rest.length > 0 && (/^https?:\/\//i.test(rest) || rest.startsWith('<'));
}

function parseFenceOpen(trimmed: string): { char: string; len: number } | null {
  const ch = trimmed[0];
  if (ch !== '`' && ch !== '~') return null;
  let len = 0;
  while (len < trimmed.length && trimmed[len] === ch) len += 1;
  if (len < 3) return null;
  // Backtick info string cannot contain backticks.
  if (ch === '`' && trimmed.slice(len).includes('`')) return null;
  return { char: ch, len };
}

function isFenceClose(trimmed: string, fenceChar: string, fenceLen: number): boolean {
  let len = 0;
  while (len < trimmed.length && trimmed[len] === fenceChar) len += 1;
  if (len < fenceLen) return false;
  return trimmed.slice(len).trim().length === 0;
}

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9]/.test(ch));
}

function findClosingInlineCode(text: string, from: number, tickLen: number): number {
  let i = from;
  while (i < text.length) {
    if (text[i] === '`') {
      let run = 0;
      while (i + run < text.length && text[i + run] === '`') run += 1;
      if (run === tickLen) return i;
      i += run;
      continue;
    }
    i += 1;
  }
  return -1;
}

function findMatchingParen(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i += 1) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findMatchingBracket(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i += 1) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (text[i] === '[') depth += 1;
    else if (text[i] === ']') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

interface InlineState {
  inHtmlComment: boolean;
  inObsidianComment: boolean;
}

function scanInline(
  source: string,
  start: number,
  end: number,
  baseOffset: number,
  skipCode: boolean,
  builder: SpeechBuilder,
  state: InlineState,
): void {
  let i = start;
  while (i < end) {
    // Active multi-line HTML comment
    if (state.inHtmlComment) {
      const close = source.indexOf('-->', i);
      if (close === -1 || close + 3 > end) return;
      state.inHtmlComment = false;
      i = close + 3;
      continue;
    }

    // Active multi-line Obsidian comment
    if (state.inObsidianComment) {
      const close = source.indexOf('%%', i);
      if (close === -1 || close + 2 > end) return;
      state.inObsidianComment = false;
      i = close + 2;
      continue;
    }

    // Start of HTML comment
    if (source.startsWith('<!--', i)) {
      const close = source.indexOf('-->', i + 4);
      if (close === -1 || close + 3 > end) {
        state.inHtmlComment = true;
        return;
      }
      i = close + 3;
      continue;
    }

    // Start of Obsidian comment
    if (source.startsWith('%%', i)) {
      const close = source.indexOf('%%', i + 2);
      if (close === -1 || close + 2 > end) {
        state.inObsidianComment = true;
        return;
      }
      i = close + 2;
      continue;
    }

    const ch = source[i];

    // Escaped character
    if (ch === '\\' && i + 1 < end) {
      builder.emitChar(source[i + 1], baseOffset + i + 1, baseOffset + i + 2);
      i += 2;
      continue;
    }

    // Inline code
    if (ch === '`') {
      let ticks = 0;
      while (i + ticks < end && source[i + ticks] === '`') ticks += 1;
      const close = findClosingInlineCode(source.slice(0, end), i + ticks, ticks);
      if (close !== -1) {
        if (!skipCode) {
          for (let j = i + ticks; j < close; j += 1) {
            builder.emitChar(source[j], baseOffset + j, baseOffset + j + 1);
          }
        }
        i = close + ticks;
        continue;
      }
    }

    // Embeds: ![[...]] or ![alt](url)
    if (ch === '!') {
      if (source.startsWith('![[', i)) {
        const close = source.indexOf(']]', i + 3);
        if (close !== -1 && close + 2 <= end) {
          i = close + 2;
          continue;
        }
      } else if (i + 1 < end && source[i + 1] === '[') {
        const closeBracket = findMatchingBracket(source.slice(0, end), i + 1);
        if (closeBracket !== -1 && closeBracket + 1 < end && source[closeBracket + 1] === '(') {
          const closeParen = findMatchingParen(source.slice(0, end), closeBracket + 1);
          if (closeParen !== -1) {
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // Wiki-links: [[target|alias]] or [[target]]
    if (source.startsWith('[[', i)) {
      const close = source.indexOf(']]', i + 2);
      if (close !== -1 && close + 2 <= end) {
        const innerStart = i + 2;
        const inner = source.slice(innerStart, close);
        const pipeOffset = inner.indexOf('|');
        if (pipeOffset !== -1) {
          const aliasStart = innerStart + pipeOffset + 1;
          scanInline(source, aliasStart, close, baseOffset, skipCode, builder, state);
        } else {
          const hashOffset = inner.indexOf('#');
          if (hashOffset === 0) {
            // [[#Heading]] -> Heading
            scanInline(source, innerStart + 1, close, baseOffset, skipCode, builder, state);
          } else if (hashOffset > 0) {
            // [[Note#Heading]] -> Note
            scanInline(source, innerStart, innerStart + hashOffset, baseOffset, skipCode, builder, state);
          } else {
            scanInline(source, innerStart, close, baseOffset, skipCode, builder, state);
          }
        }
        i = close + 2;
        continue;
      }
    }

    // Markdown links: [label](url)
    if (ch === '[') {
      const closeBracket = findMatchingBracket(source.slice(0, end), i);
      if (closeBracket !== -1 && closeBracket + 1 < end && source[closeBracket + 1] === '(') {
        const closeParen = findMatchingParen(source.slice(0, end), closeBracket + 1);
        if (closeParen !== -1) {
          scanInline(source, i + 1, closeBracket, baseOffset, skipCode, builder, state);
          i = closeParen + 1;
          continue;
        }
      }
      // Footnote marker [^1]
      if (i + 1 < end && source[i + 1] === '^' && closeBracket !== -1) {
        i = closeBracket + 1;
        continue;
      }
    }

    // Angle-bracket autolinks <https://...> or inline HTML tags <tag> / </tag>
    if (ch === '<') {
      const close = source.indexOf('>', i + 1);
      if (close !== -1 && close < end) {
        const inside = source.slice(i + 1, close);
        if (/^(?:https?:\/\/|mailto:)/i.test(inside) || /^\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^>]*)?\/?$/.test(inside)) {
          i = close + 1;
          continue;
        }
      }
    }

    // Bare URLs (https://..., http://...)
    if ((ch === 'h' || ch === 'H') && /^https?:\/\//i.test(source.slice(i, end))) {
      let j = i;
      while (j < end && !/\s/.test(source[j])) j += 1;
      // Preserve trailing sentence punctuation attached to URL
      while (j > i && /[.,!?;:)]/.test(source[j - 1])) j -= 1;
      i = j;
      continue;
    }

    // Two-char formatting markers: **, __, ~~, ==
    if (
      i + 1 < end &&
      ((ch === '*' && source[i + 1] === '*') ||
        (ch === '_' && source[i + 1] === '_') ||
        (ch === '~' && source[i + 1] === '~') ||
        (ch === '=' && source[i + 1] === '='))
    ) {
      i += 2;
      continue;
    }

    // Single-char emphasis markers: * or _ (avoid stripping underscores inside snake_case)
    if (ch === '*') {
      i += 1;
      continue;
    }
    if (ch === '_') {
      const prev = i > start ? source[i - 1] : undefined;
      const next = i + 1 < end ? source[i + 1] : undefined;
      if (!(isWordChar(prev) && isWordChar(next))) {
        i += 1;
        continue;
      }
    }

    // Inline #tag -> read tag name without '#'
    if (ch === '#' && (i === start || /\s/.test(source[i - 1])) && i + 1 < end && /[A-Za-z0-9_]/.test(source[i + 1])) {
      i += 1;
      continue;
    }

    builder.emitChar(ch, baseOffset + i, baseOffset + i + 1);
    i += 1;
  }
}

export function extractSpeechFromMarkdown(
  source: string,
  options: ExtractionOptions = DEFAULT_EXTRACTION_OPTIONS,
): ExtractedSpeech {
  const baseOffset = options.baseOffset ?? 0;
  const lines = splitLines(source);
  const builder = new SpeechBuilder();
  const inlineState: InlineState = {
    inHtmlComment: false,
    inObsidianComment: false,
  };

  let idx = 0;

  // 1. YAML frontmatter at start of document
  if (options.skipFrontmatter && lines.length > 0 && lines[0].raw.trim() === '---') {
    for (let j = 1; j < lines.length; j += 1) {
      const t = lines[j].raw.trim();
      if (t === '---' || t === '...') {
        idx = j + 1;
        break;
      }
    }
  }

  let activeFence: { char: string; len: number } | null = null;
  let inCallout = false;

  while (idx < lines.length) {
    const line = lines[idx];
    const trimmed = line.raw.trim();

    // Active fenced code block
    if (activeFence) {
      if (isFenceClose(trimmed, activeFence.char, activeFence.len)) {
        activeFence = null;
        builder.emitBlockBreak();
      } else if (!options.skipCode) {
        scanInline(source, line.start, line.end, baseOffset, false, builder, inlineState);
        builder.emitBlockBreak();
      }
      idx += 1;
      continue;
    }

    // Blank line -> block break
    if (trimmed.length === 0) {
      inCallout = false;
      builder.emitBlockBreak();
      idx += 1;
      continue;
    }

    // Fenced code open
    const fenceOpen = parseFenceOpen(trimmed);
    if (fenceOpen) {
      activeFence = fenceOpen;
      builder.emitBlockBreak();
      idx += 1;
      continue;
    }

    // Horizontal rule or reference link definition
    if (isHorizontalRule(trimmed) || isReferenceLinkDefinition(trimmed)) {
      builder.emitBlockBreak();
      idx += 1;
      continue;
    }

    // Markdown table detection: line has '|' and next line is separator
    if (
      options.skipTables &&
      trimmed.includes('|') &&
      idx + 1 < lines.length &&
      isTableSeparatorLine(lines[idx + 1].raw.trim())
    ) {
      builder.emitBlockBreak();
      idx += 2;
      while (idx < lines.length && lines[idx].raw.trim().includes('|')) {
        idx += 1;
      }
      continue;
    }

    // Compute line content start after leading indentation
    let pos = line.start;
    while (pos < line.end && (source[pos] === ' ' || source[pos] === '\t')) pos += 1;

    // Strip blockquote markers `> `
    let isBlockquote = false;
    while (pos < line.end && source[pos] === '>') {
      isBlockquote = true;
      pos += 1;
      if (pos < line.end && source[pos] === ' ') pos += 1;
    }

    // Callout header `> [!note] Title`
    if (isBlockquote && source.startsWith('[!', pos)) {
      const closeBracket = source.indexOf(']', pos + 2);
      if (closeBracket !== -1 && closeBracket < line.end) {
        inCallout = true;
        pos = closeBracket + 1;
        if (pos < line.end && (source[pos] === '+' || source[pos] === '-')) pos += 1;
        while (pos < line.end && source[pos] === ' ') pos += 1;
        builder.emitBlockBreak();
        if (pos < line.end) {
          scanInline(source, pos, line.end, baseOffset, options.skipCode, builder, inlineState);
          builder.emitBlockBreak();
        }
        idx += 1;
        continue;
      }
    } else if (!isBlockquote) {
      inCallout = false;
    }

    // Heading: 1..6 '#' followed by space or end-of-line
    if (source[pos] === '#') {
      let hashes = 0;
      while (pos + hashes < line.end && source[pos + hashes] === '#') hashes += 1;
      if (hashes >= 1 && hashes <= 6 && (pos + hashes === line.end || source[pos + hashes] === ' ')) {
        builder.emitBlockBreak();
        if (options.readHeadings) {
          let hStart = pos + hashes;
          while (hStart < line.end && source[hStart] === ' ') hStart += 1;
          // Trim optional closing hashes `## Title ##`
          let hEnd = line.end;
          while (hEnd > hStart && source[hEnd - 1] === ' ') hEnd -= 1;
          let trail = hEnd;
          while (trail > hStart && source[trail - 1] === '#') trail -= 1;
          if (trail < hEnd && (trail === hStart || source[trail - 1] === ' ')) {
            hEnd = trail;
            while (hEnd > hStart && source[hEnd - 1] === ' ') hEnd -= 1;
          }
          scanInline(source, hStart, hEnd, baseOffset, options.skipCode, builder, inlineState);
          builder.emitBlockBreak();
        }
        idx += 1;
        continue;
      }
    }

    // List items & task checkboxes
    let isListItem = false;
    if ((source[pos] === '-' || source[pos] === '*' || source[pos] === '+') && pos + 1 < line.end && source[pos + 1] === ' ') {
      isListItem = true;
      pos += 2;
    } else {
      let digits = pos;
      while (digits < line.end && source[digits] >= '0' && source[digits] <= '9') digits += 1;
      if (
        digits > pos &&
        digits + 1 < line.end &&
        (source[digits] === '.' || source[digits] === ')') &&
        source[digits + 1] === ' '
      ) {
        isListItem = true;
        pos = digits + 2;
      }
    }

    if (isListItem) {
      builder.emitBlockBreak();
      // Task checkbox `[ ] `, `[x] `, `[X] `
      if (
        pos + 3 < line.end &&
        source[pos] === '[' &&
        (source[pos + 1] === ' ' || source[pos + 1] === 'x' || source[pos + 1] === 'X') &&
        source[pos + 2] === ']' &&
        source[pos + 3] === ' '
      ) {
        pos += 4;
      }
    }

    // Emit inline content for this line
    scanInline(source, pos, line.end, baseOffset, options.skipCode, builder, inlineState);

    // Join soft-wrapped lines inside the same paragraph with a space; break after list items or callouts
    if (isListItem || inCallout) {
      builder.emitBlockBreak();
    } else {
      builder.emitSpace();
    }

    idx += 1;
  }

  return builder.build();
}

export function mapSpeechRangeToSource(
  extracted: ExtractedSpeech,
  speechStart: number,
  speechEnd: number,
): SourceRange | null {
  const clampedStart = Math.max(0, Math.min(speechStart, extracted.text.length));
  const clampedEnd = Math.max(clampedStart, Math.min(speechEnd, extracted.text.length));

  let from = -1;
  let to = -1;

  for (let i = clampedStart; i < clampedEnd; i += 1) {
    const s = extracted.sourceStarts[i];
    const e = extracted.sourceEnds[i];
    if (s !== -1 && e !== -1) {
      if (from === -1) from = s;
      to = e;
    }
  }

  if (from === -1 || to === -1) return null;
  return { from, to };
}
