import { Extension, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView } from '@codemirror/view';
import { SourceRange } from '../text/markdown-extractor';

export interface CiceroHighlightState {
  sentence: SourceRange | null;
  word: SourceRange | null;
}

export const setCiceroHighlight = StateEffect.define<CiceroHighlightState | null>();

const sentenceMark = Decoration.mark({ class: 'cicero-highlight-sentence' });
const wordMark = Decoration.mark({ class: 'cicero-highlight-word' });

function buildDecorations(docLength: number, highlight: CiceroHighlightState | null): DecorationSet {
  if (!highlight) return Decoration.none;

  const marks: { from: number; to: number; deco: Decoration }[] = [];

  if (highlight.sentence) {
    const from = Math.max(0, Math.min(highlight.sentence.from, docLength));
    const to = Math.max(from, Math.min(highlight.sentence.to, docLength));
    if (to > from) {
      marks.push({ from, to, deco: sentenceMark });
    }
  }

  if (highlight.word) {
    const from = Math.max(0, Math.min(highlight.word.from, docLength));
    const to = Math.max(from, Math.min(highlight.word.to, docLength));
    if (to > from) {
      marks.push({ from, to, deco: wordMark });
    }
  }

  if (marks.length === 0) return Decoration.none;

  // RangeSetBuilder requires ranges sorted by `from` ascending, then `to` ascending.
  marks.sort((a, b) => (a.from !== b.from ? a.from - b.from : a.to - b.to));

  const builder = new RangeSetBuilder<Decoration>();
  for (const item of marks) {
    builder.add(item.from, item.to, item.deco);
  }
  return builder.finish();
}

export const ciceroHighlightField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setCiceroHighlight)) {
        return buildDecorations(tr.state.doc.length, effect.value);
      }
    }
    if (tr.docChanged) {
      return decorations.map(tr.changes);
    }
    return decorations;
  },
  provide: field => EditorView.decorations.from(field),
});

export function createCiceroHighlightExtension(): Extension {
  return [ciceroHighlightField];
}

export function applyHighlightToEditor(
  view: EditorView,
  highlight: CiceroHighlightState | null,
  followRange: SourceRange | null,
): void {
  const effects: StateEffect<unknown>[] = [setCiceroHighlight.of(highlight)];
  if (followRange) {
    const pos = Math.max(0, Math.min(followRange.from, view.state.doc.length));
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    effects.push(
      EditorView.scrollIntoView(pos, {
        y: prefersReducedMotion ? 'nearest' : 'center',
        yMargin: 72,
      }),
    );
  }
  view.dispatch({ effects });
}

export function clearHighlightFromEditor(view: EditorView): void {
  view.dispatch({ effects: [setCiceroHighlight.of(null)] });
}
