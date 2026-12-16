import { Extension, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, ViewPlugin } from '@codemirror/view';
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

export class EditorHighlightBridge {
  private readonly views = new Set<EditorView>();
  private targetContainer: HTMLElement | null = null;
  private readonly onManualScroll: () => void;

  constructor(onManualScroll: () => void) {
    this.onManualScroll = onManualScroll;
  }

  registerView(view: EditorView): void {
    this.views.add(view);
  }

  unregisterView(view: EditorView): void {
    this.views.delete(view);
  }

  handleScrollEvent(view: EditorView): void {
    if (this.isTargetView(view)) {
      this.onManualScroll();
    }
  }

  setTargetContainer(containerEl: HTMLElement | null): void {
    if (this.targetContainer !== containerEl) {
      this.clearAll();
      this.targetContainer = containerEl;
    }
  }

  applyHighlight(highlight: CiceroHighlightState | null, followRange: SourceRange | null): void {
    for (const view of this.views) {
      if (this.isTargetView(view)) {
        dispatchHighlight(view, highlight, followRange);
      } else {
        dispatchHighlight(view, null, null);
      }
    }
  }

  clearAll(): void {
    for (const view of this.views) {
      dispatchHighlight(view, null, null);
    }
  }

  dispose(): void {
    this.clearAll();
    this.targetContainer = null;
    this.views.clear();
  }

  private isTargetView(view: EditorView): boolean {
    return Boolean(this.targetContainer && this.targetContainer.contains(view.dom));
  }
}

export function createCiceroHighlightExtension(bridge: EditorHighlightBridge): Extension {
  const tracker = ViewPlugin.fromClass(
    class {
      private readonly view: EditorView;
      private readonly onScroll = (): void => {
        bridge.handleScrollEvent(this.view);
      };

      constructor(view: EditorView) {
        this.view = view;
        bridge.registerView(view);
        view.scrollDOM.addEventListener('wheel', this.onScroll, { passive: true });
        view.scrollDOM.addEventListener('touchstart', this.onScroll, { passive: true });
      }

      destroy(): void {
        this.view.scrollDOM.removeEventListener('wheel', this.onScroll);
        this.view.scrollDOM.removeEventListener('touchstart', this.onScroll);
        bridge.unregisterView(this.view);
      }
    },
  );

  return [ciceroHighlightField, tracker];
}

function dispatchHighlight(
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
