import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXTRACTION_OPTIONS,
  extractSpeechFromMarkdown,
  mapSpeechRangeToSource,
} from '../src/text/markdown-extractor';

describe('extractSpeechFromMarkdown', () => {
  it('skips YAML frontmatter and reads headings without hashes', () => {
    const md = [
      '---',
      'title: On Rhetoric',
      'tags: [speech, notes]',
      '---',
      '# First chapter',
      '',
      'Cicero begins with clarity.',
    ].join('\n');

    const extracted = extractSpeechFromMarkdown(md, DEFAULT_EXTRACTION_OPTIONS);
    expect(extracted.text).toBe('First chapter\nCicero begins with clarity.');

    const headingStart = extracted.text.indexOf('First chapter');
    const headingRange = mapSpeechRangeToSource(extracted, headingStart, headingStart + 'First chapter'.length);
    expect(headingRange).not.toBeNull();
    expect(md.slice(headingRange!.from, headingRange!.to)).toBe('First chapter');
  });

  it('skips headings when readHeadings is false', () => {
    const md = '## Hidden heading\n\nVisible body.';
    const extracted = extractSpeechFromMarkdown(md, {
      ...DEFAULT_EXTRACTION_OPTIONS,
      readHeadings: false,
    });
    expect(extracted.text).toBe('Visible body.');
  });

  it('reads link labels and wiki-link aliases without URLs', () => {
    const md =
      'Read [Obsidian docs](https://docs.obsidian.md) and [[Marcus Tullius|Cicero]] or [[Atlas#Notes]] and visit https://woodoffice.co.';
    const extracted = extractSpeechFromMarkdown(md, DEFAULT_EXTRACTION_OPTIONS);
    expect(extracted.text).toBe('Read Obsidian docs and Cicero or Atlas and visit .');

    const aliasIdx = extracted.text.indexOf('Cicero');
    const aliasRange = mapSpeechRangeToSource(extracted, aliasIdx, aliasIdx + 6);
    expect(md.slice(aliasRange!.from, aliasRange!.to)).toBe('Cicero');

    const labelIdx = extracted.text.indexOf('Obsidian docs');
    const labelRange = mapSpeechRangeToSource(extracted, labelIdx, labelIdx + 'Obsidian docs'.length);
    expect(md.slice(labelRange!.from, labelRange!.to)).toBe('Obsidian docs');
  });

  it('skips fenced code, inline code, comments, tables, and embeds', () => {
    const md = [
      'Before code.',
      '',
      '```ts',
      'const hidden = 42;',
      '```',
      '',
      'Inline `secret()` skipped.',
      '<!-- html comment -->',
      '%% obsidian',
      'multi-line comment %%',
      '![[diagram.png]]',
      '![photo](https://example.com/a.jpg)',
      '',
      '| Col A | Col B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '',
      'After table.',
    ].join('\n');

    const extracted = extractSpeechFromMarkdown(md, DEFAULT_EXTRACTION_OPTIONS);
    expect(extracted.text).toBe('Before code.\nInline skipped.\nAfter table.');
  });

  it('strips emphasis markers while preserving snake_case and exact source offsets', () => {
    const md = 'Use **bold** and *italic* with my_var_name today.';
    const extracted = extractSpeechFromMarkdown(md, DEFAULT_EXTRACTION_OPTIONS);
    expect(extracted.text).toBe('Use bold and italic with my_var_name today.');

    const boldIdx = extracted.text.indexOf('bold');
    const boldRange = mapSpeechRangeToSource(extracted, boldIdx, boldIdx + 4);
    expect(md.slice(boldRange!.from, boldRange!.to)).toBe('bold');

    const varIdx = extracted.text.indexOf('my_var_name');
    const varRange = mapSpeechRangeToSource(extracted, varIdx, varIdx + 'my_var_name'.length);
    expect(md.slice(varRange!.from, varRange!.to)).toBe('my_var_name');
  });

  it('applies baseOffset accurately for selections', () => {
    const fullDoc = 'Intro paragraph.\n\nSelected **phrase** here.';
    const selectionStart = fullDoc.indexOf('Selected');
    const selection = fullDoc.slice(selectionStart);

    const extracted = extractSpeechFromMarkdown(selection, {
      ...DEFAULT_EXTRACTION_OPTIONS,
      skipFrontmatter: false,
      baseOffset: selectionStart,
    });

    const phraseIdx = extracted.text.indexOf('phrase');
    const range = mapSpeechRangeToSource(extracted, phraseIdx, phraseIdx + 6);
    expect(fullDoc.slice(range!.from, range!.to)).toBe('phrase');
  });
});
