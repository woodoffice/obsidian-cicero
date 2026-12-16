import { EditorView } from '@codemirror/view';
import { Editor, MarkdownView, Notice, Plugin } from 'obsidian';
import {
  applyHighlightToEditor,
  clearHighlightFromEditor,
  createCiceroHighlightExtension,
} from './editor/highlight-extension';
import { SpeechEngine, VoiceInfo, resolveVoice } from './engine/types';
import { WebSpeechEngine } from './engine/web-speech-engine';
import { PlaybackController, PlaybackSnapshot, SessionOrigin } from './playback/controller';
import {
  CiceroSettings,
  CiceroSettingsHost,
  CiceroSettingTab,
  DEFAULT_SETTINGS,
  toExtractionOptions,
  toVoicePreference,
} from './settings';
import { extractSpeechFromMarkdown } from './text/markdown-extractor';
import { segmentSpeech } from './text/segmenter';
import { PlayerBar } from './ui/player-bar';

interface EditorWithCm extends Editor {
  cm?: EditorView;
}

export default class CiceroPlugin extends Plugin implements CiceroSettingsHost {
  settings: CiceroSettings = { ...DEFAULT_SETTINGS };
  engine!: SpeechEngine;

  private controller!: PlaybackController;
  private playerBar!: PlayerBar;
  private unsubscribeController: (() => void) | null = null;
  private unsubscribeVoices: (() => void) | null = null;

  private activeEditorView: EditorView | null = null;
  private activeScrollEl: HTMLElement | null = null;
  private userScrolledAway = false;
  private lastFollowedSegmentIndex = -1;
  private lastSessionOrigin: SessionOrigin = 'note';

  private readonly onManualScroll = (): void => {
    this.userScrolledAway = true;
  };

  async onload(): Promise<void> {
    await this.loadSettings();

    this.engine = new WebSpeechEngine();
    this.controller = new PlaybackController(this.engine);

    this.playerBar = new PlayerBar({
      onTogglePlayPause: () => this.controller.togglePlayPause(),
      onStop: () => this.stopPlayback(),
      onRateChange: rate => {
        this.settings.speed = rate;
        this.applyRateChange(rate);
        void this.saveSettings();
      },
      onRestartAfterEdit: () => this.restartActiveNote(),
      onDismissEditNotice: () => this.controller.dismissEditNotice(),
    });

    this.unsubscribeVoices = this.engine.onVoicesChanged(() => {
      // Voices updated asynchronously; next playback resolves automatically.
    });

    this.unsubscribeController = this.controller.subscribe(snapshot => {
      this.handleSnapshot(snapshot);
    });

    this.registerEditorExtension(createCiceroHighlightExtension());
    this.addSettingTab(new CiceroSettingTab(this.app, this));

    this.addRibbonIcon('volume-2', 'Read note with Cicero', () => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (!view) {
        new Notice('Open a note to read aloud.');
        return;
      }
      if (view.editor.somethingSelected()) {
        this.readSelection(view);
      } else {
        this.readNote(view);
      }
    });

    this.addCommand({
      id: 'read-selection',
      name: 'Read selection',
      editorCheckCallback: (checking, _editor, ctx) => {
        const view = ctx instanceof MarkdownView ? ctx : this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view || !view.editor.somethingSelected()) return false;
        if (!checking) this.readSelection(view);
        return true;
      },
    });

    this.addCommand({
      id: 'read-note',
      name: 'Read note',
      editorCheckCallback: (checking, _editor, ctx) => {
        const view = ctx instanceof MarkdownView ? ctx : this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view) return false;
        if (!checking) this.readNote(view);
        return true;
      },
    });

    this.addCommand({
      id: 'read-from-cursor',
      name: 'Read from cursor',
      editorCheckCallback: (checking, _editor, ctx) => {
        const view = ctx instanceof MarkdownView ? ctx : this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view) return false;
        if (!checking) this.readFromCursor(view);
        return true;
      },
    });

    this.addCommand({
      id: 'toggle-play-pause',
      name: 'Play or pause',
      callback: () => {
        const snap = this.controller.getSnapshot();
        if (snap.state === 'idle') {
          const view = this.app.workspace.getActiveViewOfType(MarkdownView);
          if (!view) {
            new Notice('Open a note to read aloud.');
            return;
          }
          if (view.editor.somethingSelected()) {
            this.readSelection(view);
          } else {
            this.readNote(view);
          }
        } else {
          this.controller.togglePlayPause();
        }
      },
    });

    this.addCommand({
      id: 'stop',
      name: 'Stop reading',
      callback: () => this.stopPlayback(),
    });

    this.addCommand({
      id: 'previous-sentence',
      name: 'Previous sentence',
      callback: () => {
        this.userScrolledAway = false;
        this.controller.previous();
      },
    });

    this.addCommand({
      id: 'next-sentence',
      name: 'Next sentence',
      callback: () => {
        this.userScrolledAway = false;
        this.controller.next();
      },
    });

    this.registerEvent(
      this.app.workspace.on('editor-menu', (menu, editor, info) => {
        const view = info instanceof MarkdownView ? info : this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view) return;

        if (editor.somethingSelected()) {
          menu.addItem(item => {
            item
              .setTitle('Read selection with Cicero')
              .setIcon('volume-2')
              .onClick(() => this.readSelection(view));
          });
        }

        menu.addItem(item => {
          item
            .setTitle('Read from here with Cicero')
            .setIcon('volume-2')
            .onClick(() => this.readFromCursor(view));
        });
      }),
    );

    this.registerEvent(
      this.app.workspace.on('editor-change', (_editor, info) => {
        const filePath = info.file?.path;
        if (filePath) {
          this.controller.notifyNoteEdited(filePath);
        }
      }),
    );
  }

  onunload(): void {
    this.clearEditorState();
    this.playerBar?.unmount();
    this.unsubscribeController?.();
    this.unsubscribeVoices?.();
    this.controller?.dispose();
    this.engine?.dispose();
  }

  async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as Partial<CiceroSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  applyRateChange(rate: number): void {
    this.controller.setRate(rate);
  }

  applyVoiceChange(voiceId: string): void {
    const voice = this.engine.getVoices().find(v => v.id === voiceId);
    this.settings.voiceId = voice?.id ?? voiceId;
    this.settings.voiceName = voice?.name ?? '';
    this.settings.voiceLang = voice?.lang ?? '';
    this.controller.setVoice(toVoicePreference(this.settings));
  }

  refreshVoices(): VoiceInfo[] {
    return this.engine.refreshVoices();
  }

  previewVoice(sampleText: string): void {
    this.controller.stop();
    const voice = resolveVoice(this.engine.getVoices(), toVoicePreference(this.settings));
    this.engine.speak(
      {
        text: sampleText,
        voiceId: voice?.id ?? null,
        lang: voice?.lang,
        rate: this.settings.speed,
      },
      {
        onStart: () => undefined,
        onBoundary: () => undefined,
        onPause: () => undefined,
        onResume: () => undefined,
        onEnd: () => undefined,
        onError: () => undefined,
      },
    );
  }

  stopPreview(): void {
    this.engine.stop();
  }

  private readSelection(view: MarkdownView): void {
    const editor = view.editor;
    const fromPos = editor.getCursor('from');
    const toPos = editor.getCursor('to');
    const fromOffset = editor.posToOffset(fromPos);
    const toOffset = editor.posToOffset(toPos);
    if (toOffset <= fromOffset) {
      new Notice('Select some text to read aloud.');
      return;
    }

    const selectedText = editor.getValue().slice(fromOffset, toOffset);
    const options = toExtractionOptions(this.settings, fromOffset);
    // Selections never start with document frontmatter unless user selected from byte 0
    if (fromOffset > 0) options.skipFrontmatter = false;

    const extracted = extractSpeechFromMarkdown(selectedText, options);
    const segments = segmentSpeech(extracted, { locale: this.settings.voiceLang || undefined });
    if (segments.length === 0) {
      new Notice('No readable text found in selection.');
      return;
    }

    this.startInView(view, 'selection', extracted, segments, 0);
  }

  private readNote(view: MarkdownView): void {
    const fullText = view.editor.getValue();
    const extracted = extractSpeechFromMarkdown(fullText, toExtractionOptions(this.settings, 0));
    const segments = segmentSpeech(extracted, { locale: this.settings.voiceLang || undefined });
    if (segments.length === 0) {
      new Notice('No readable text found in this note.');
      return;
    }

    this.startInView(view, 'note', extracted, segments, 0);
  }

  private readFromCursor(view: MarkdownView): void {
    const fullText = view.editor.getValue();
    const cursorOffset = view.editor.posToOffset(view.editor.getCursor());
    const extracted = extractSpeechFromMarkdown(fullText, toExtractionOptions(this.settings, 0));
    const segments = segmentSpeech(extracted, { locale: this.settings.voiceLang || undefined });
    if (segments.length === 0) {
      new Notice('No readable text found in this note.');
      return;
    }

    const startIndex = segments.findIndex(seg => seg.sourceEnd > cursorOffset);
    this.startInView(view, 'cursor', extracted, segments, startIndex === -1 ? 0 : startIndex);
  }

  private restartActiveNote(): void {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      this.controller.dismissEditNotice();
      return;
    }
    if (this.lastSessionOrigin === 'cursor') {
      this.readFromCursor(view);
    } else {
      this.readNote(view);
    }
  }

  private startInView(
    view: MarkdownView,
    origin: SessionOrigin,
    extracted: ReturnType<typeof extractSpeechFromMarkdown>,
    segments: ReturnType<typeof segmentSpeech>,
    startIndex: number,
  ): void {
    const filePath = view.file?.path ?? '';
    this.lastSessionOrigin = origin;
    this.userScrolledAway = false;
    this.lastFollowedSegmentIndex = -1;

    this.attachToView(view);

    this.controller.startSession({
      filePath,
      origin,
      extracted,
      segments,
      startIndex,
      rate: this.settings.speed,
      voicePreference: toVoicePreference(this.settings),
    });
  }

  private stopPlayback(): void {
    this.controller.stop();
    this.clearEditorState();
    this.playerBar.unmount();
  }

  private attachToView(view: MarkdownView): void {
    this.clearEditorState();

    const cm = (view.editor as EditorWithCm).cm ?? null;
    this.activeEditorView = cm;
    if (cm?.scrollDOM) {
      this.activeScrollEl = cm.scrollDOM;
      this.activeScrollEl.addEventListener('wheel', this.onManualScroll, { passive: true });
      this.activeScrollEl.addEventListener('touchstart', this.onManualScroll, { passive: true });
    }

    this.playerBar.mount(view.contentEl);
  }

  private clearEditorState(): void {
    if (this.activeEditorView) {
      clearHighlightFromEditor(this.activeEditorView);
      this.activeEditorView = null;
    }
    if (this.activeScrollEl) {
      this.activeScrollEl.removeEventListener('wheel', this.onManualScroll);
      this.activeScrollEl.removeEventListener('touchstart', this.onManualScroll);
      this.activeScrollEl = null;
    }
    this.lastFollowedSegmentIndex = -1;
  }

  private handleSnapshot(snapshot: PlaybackSnapshot): void {
    this.playerBar.update(snapshot);

    if (!this.activeEditorView) return;

    if (
      snapshot.state === 'idle' ||
      snapshot.state === 'completed' ||
      snapshot.state === 'error' ||
      !snapshot.currentSegment ||
      this.settings.highlightStyle === 'off'
    ) {
      clearHighlightFromEditor(this.activeEditorView);
      return;
    }

    const sentenceRange = {
      from: snapshot.currentSegment.sourceStart,
      to: snapshot.currentSegment.sourceEnd,
    };
    const wordRange =
      this.settings.highlightStyle === 'sentence-word' ? snapshot.wordRange : null;

    const shouldFollow =
      this.settings.followText &&
      !this.userScrolledAway &&
      snapshot.currentIndex !== this.lastFollowedSegmentIndex;

    if (shouldFollow) {
      this.lastFollowedSegmentIndex = snapshot.currentIndex;
    }

    applyHighlightToEditor(
      this.activeEditorView,
      { sentence: sentenceRange, word: wordRange },
      shouldFollow ? sentenceRange : null,
    );
  }
}
