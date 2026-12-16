import { MarkdownView, Notice, Platform, Plugin, addIcon } from 'obsidian';
import {
  EditorHighlightBridge,
  createCiceroHighlightExtension,
} from './editor/highlight-extension';
import { CombinedEngine } from './engine/combined-engine';
import { LocalServerEngine, isLoopbackUrl } from './engine/local-server-engine';
import { VoiceInfo, resolveVoice } from './engine/types';
import { WebSpeechEngine } from './engine/web-speech-engine';
import { PlaybackController, PlaybackSnapshot, SessionOrigin } from './playback/controller';
import {
  CiceroSettings,
  CiceroSettingsHost,
  CiceroSettingTab,
  DEFAULT_SETTINGS,
  migrateSettings,
  toExtractionOptions,
  toVoicePreference,
} from './settings';
import {
  LegacyCiceroSettings,
  NARRATION_CHUNKING_OPTIONS,
  NarrationChunking,
  appLocale,
} from './settings-helpers';
import { extractSpeechFromMarkdown } from './text/markdown-extractor';
import { segmentSpeech } from './text/segmenter';
import { PlayerBar } from './ui/player-bar';

const WAVEFORM_ICON_ID = 'cicero-waveform';
// 5-bar waveform matching the provided reference SVG (100x100 viewBox per Obsidian addIcon API).
const WAVEFORM_ICON_SVG =
  '<path d="M16 40v20M33 18v64M50 32v36M67 24v52M84 40v20" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>';

export default class CiceroPlugin extends Plugin implements CiceroSettingsHost {
  settings: CiceroSettings = { ...DEFAULT_SETTINGS };
  engine!: CombinedEngine;
  private localEngine!: LocalServerEngine;

  private controller!: PlaybackController;
  private playerBar!: PlayerBar;
  private highlightBridge!: EditorHighlightBridge;
  private unsubscribeController: (() => void) | null = null;

  private userScrolledAway = false;
  private lastFollowedSegmentIndex = -1;
  private lastSelectionRange: { from: number; to: number } | null = null;
  private previewActive = false;
  private previewToken = 0;
  private previewStateCallback: ((playing: boolean) => void) | null = null;
  private readonly headerActions = new Map<MarkdownView, HTMLElement>();
  private activePlaybackView: MarkdownView | null = null;
  private lastSnapshotState: PlaybackSnapshot['state'] = 'idle';
  private lastEnabledHighlightStyle: 'sentence-word' | 'sentence' = 'sentence-word';

  async onload(): Promise<void> {
    await this.loadSettings();
    addIcon(WAVEFORM_ICON_ID, WAVEFORM_ICON_SVG);

    if (this.settings.highlightStyle !== 'off') {
      this.lastEnabledHighlightStyle = this.settings.highlightStyle;
    }

    this.localEngine = new LocalServerEngine(
      isLoopbackUrl(this.settings.localServerUrl) ? this.settings.localServerUrl : DEFAULT_SETTINGS.localServerUrl,
    );
    this.engine = new CombinedEngine(new WebSpeechEngine(), this.localEngine);
    this.engine.setLocalEnabled(this.settings.localVoices && Platform.isDesktopApp);
    this.controller = new PlaybackController(this.engine, { fallbackLocale: appLocale() });
    this.controller.setChunking(this.settings.narrationChunking);
    this.highlightBridge = new EditorHighlightBridge(() => {
      this.userScrolledAway = true;
    });

    this.playerBar = new PlayerBar({
      onPrevious: () => {
        this.userScrolledAway = false;
        this.controller.previous();
      },
      onRepeat: () => {
        this.userScrolledAway = false;
        this.controller.repeat();
      },
      onTogglePlayPause: () => this.controller.togglePlayPause(),
      onNext: () => {
        this.userScrolledAway = false;
        this.controller.next();
      },
      onRateChange: rate => {
        this.settings.speed = rate;
        this.applyRateChange(rate);
        void this.saveSettings();
      },
      onToggleHighlight: () => this.toggleHighlightVisibility(),
      onStop: () => this.stopPlayback(),
    });
    this.playerBar.setHighlightEnabled(this.settings.highlightStyle !== 'off');

    this.unsubscribeController = this.controller.subscribe(snapshot => {
      this.handleSnapshot(snapshot);
    });

    // Pick up voices downloaded in system settings when the user returns to Obsidian.
    this.registerDomEvent(window, 'focus', () => {
      this.engine.refreshVoices();
    });

    if (this.settings.devTools) {
      this.addCommand({
        id: 'dev-cycle-narration-chunking',
        name: 'Developer: cycle narration chunking',
        callback: () => this.cycleNarrationChunking(),
      });
    }

    this.registerEditorExtension(createCiceroHighlightExtension(this.highlightBridge));
    this.addSettingTab(new CiceroSettingTab(this.app, this));

    this.addRibbonIcon(WAVEFORM_ICON_ID, 'Read note with Cicero', () => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (!view) {
        new Notice('Open a note to read aloud.');
        return;
      }
      this.handleHeaderTrigger(view);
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
      id: 'repeat-sentence',
      name: 'Repeat sentence',
      callback: () => {
        this.userScrolledAway = false;
        this.controller.repeat();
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
              .setIcon(WAVEFORM_ICON_ID)
              .onClick(() => this.readSelection(view));
          });
        }

        menu.addItem(item => {
          item
            .setTitle('Read from here with Cicero')
            .setIcon(WAVEFORM_ICON_ID)
            .onClick(() => this.readFromCursor(view));
        });
      }),
    );

    this.registerEvent(
      this.app.workspace.on('editor-change', (editor, info) => {
        const filePath = info.file?.path;
        if (!filePath) return;
        const snap = this.controller.getSnapshot();
        if (snap.filePath !== filePath || snap.state === 'idle') return;

        const fullText = editor.getValue();
        let source = fullText;
        let baseOffset = 0;
        let skipFrontmatter = !this.settings.readProperties;

        if (snap.origin === 'selection' && this.lastSelectionRange) {
          const from = Math.max(0, Math.min(this.lastSelectionRange.from, fullText.length));
          const to = Math.max(from, Math.min(this.lastSelectionRange.to, fullText.length));
          source = fullText.slice(from, to);
          baseOffset = from;
          if (from > 0) skipFrontmatter = false;
        }

        const options = toExtractionOptions(this.settings, baseOffset);
        options.skipFrontmatter = skipFrontmatter;
        const nextExtracted = extractSpeechFromMarkdown(source, options);
        const nextSegments = segmentSpeech(nextExtracted, {
          locale: this.settings.voiceLang || undefined,
        });

        const result = this.controller.reconcileEdit(filePath, nextExtracted, nextSegments);
        if (result === 'stopped') {
          this.highlightBridge.setTargetContainer(null);
          this.playerBar.unmount();
        }
      }),
    );

    this.registerEvent(
      this.app.workspace.on('file-open', file => {
        this.stopIfNoteChanged(file?.path ?? null);
      }),
    );

    this.registerEvent(
      this.app.workspace.on('active-leaf-change', leaf => {
        // Only another note stops reading; focusing a sidebar or settings pane does not.
        const view = leaf?.view;
        if (view instanceof MarkdownView) this.stopIfNoteChanged(view.file?.path ?? null);
        this.syncHeaderActions();
      }),
    );

    this.registerEvent(
      this.app.workspace.on('layout-change', () => {
        this.syncHeaderActions();
      }),
    );

    this.app.workspace.onLayoutReady(() => {
      this.syncHeaderActions();
    });
  }

  onunload(): void {
    for (const btn of this.headerActions.values()) {
      btn.remove();
    }
    this.headerActions.clear();
    this.activePlaybackView = null;
    this.highlightBridge?.dispose();
    this.playerBar?.unmount();
    this.unsubscribeController?.();
    this.controller?.dispose();
    this.engine?.dispose();
  }

  async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as LegacyCiceroSettings | null;
    this.settings = migrateSettings(saved);
  }

  async saveSettings(): Promise<void> {
    if (this.settings.highlightStyle !== 'off') {
      this.lastEnabledHighlightStyle = this.settings.highlightStyle;
    }
    this.playerBar?.setHighlightEnabled(this.settings.highlightStyle !== 'off');
    await this.saveData(this.settings);
    this.handleSnapshot(this.controller.getSnapshot());
  }

  private toggleHighlightVisibility(): void {
    if (this.settings.highlightStyle === 'off') {
      this.settings.highlightStyle = this.lastEnabledHighlightStyle;
    } else {
      this.lastEnabledHighlightStyle = this.settings.highlightStyle;
      this.settings.highlightStyle = 'off';
    }
    void this.saveSettings();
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

  async setLocalVoicesEnabled(enabled: boolean): Promise<VoiceInfo[]> {
    this.settings.localVoices = enabled;
    await this.saveSettings();
    this.engine.setLocalEnabled(enabled);
    return enabled ? this.localEngine.loadVoices() : [];
  }

  isPreviewPlaying(): boolean {
    return this.previewActive;
  }

  togglePreview(sampleText: string, onStateChange: (playing: boolean) => void): void {
    if (this.previewActive) {
      this.stopPreview();
      onStateChange(false);
      return;
    }

    this.stopPlayback();
    this.previewToken += 1;
    const token = this.previewToken;
    this.previewActive = true;
    this.previewStateCallback = onStateChange;
    onStateChange(true);

    const finish = (): void => {
      if (this.previewToken !== token) return;
      this.previewActive = false;
      const cb = this.previewStateCallback;
      this.previewStateCallback = null;
      cb?.(false);
    };

    const voice = resolveVoice(this.engine.getVoices(), toVoicePreference(this.settings), appLocale());
    this.engine.speak(
      {
        text: sampleText,
        voiceId: voice?.id ?? '',
        rate: this.settings.speed,
      },
      {
        onStart: () => undefined,
        onBoundary: () => undefined,
        onPause: () => undefined,
        onResume: () => undefined,
        onEnd: finish,
        onError: (_code, message) => {
          if (this.previewToken === token) new Notice(message);
          finish();
        },
      },
    );
  }

  stopPreview(): void {
    if (!this.previewActive) return;
    this.previewToken += 1;
    this.previewActive = false;
    this.engine.stop();
    const cb = this.previewStateCallback;
    this.previewStateCallback = null;
    cb?.(false);
  }

  private readSelection(view: MarkdownView): void {
    const editor = view.editor;
    const fromOffset = editor.posToOffset(editor.getCursor('from'));
    const toOffset = editor.posToOffset(editor.getCursor('to'));
    if (toOffset <= fromOffset) {
      new Notice('Select some text to read aloud.');
      return;
    }

    const fullText = editor.getValue();
    const selectedText = fullText.slice(fromOffset, toOffset);
    const options = toExtractionOptions(this.settings, fromOffset);
    if (fromOffset > 0) options.skipFrontmatter = false;

    const extracted = extractSpeechFromMarkdown(selectedText, options);
    const segments = segmentSpeech(extracted, { locale: this.settings.voiceLang || undefined });
    if (segments.length === 0) {
      new Notice('No readable text found in selection.');
      return;
    }

    this.lastSelectionRange = { from: fromOffset, to: toOffset };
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

    this.lastSelectionRange = null;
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

    this.lastSelectionRange = null;
    const startIndex = segments.findIndex(seg => seg.sourceEnd > cursorOffset);
    this.startInView(view, 'cursor', extracted, segments, startIndex === -1 ? 0 : startIndex);
  }

  private startInView(
    view: MarkdownView,
    origin: SessionOrigin,
    extracted: ReturnType<typeof extractSpeechFromMarkdown>,
    segments: ReturnType<typeof segmentSpeech>,
    startIndex: number,
  ): void {
    this.stopPreview();
    const filePath = view.file?.path ?? '';
    this.activePlaybackView = view;
    this.userScrolledAway = false;
    this.lastFollowedSegmentIndex = -1;

    this.highlightBridge.setTargetContainer(view.containerEl);
    this.playerBar.mount(view.containerEl, view.contentEl);
    this.playerBar.setCollapsed(false, this.controller.getSnapshot());

    this.controller.startSession({
      filePath,
      origin,
      extracted,
      segments,
      startIndex,
      rate: this.settings.speed,
      voicePreference: toVoicePreference(this.settings),
    });
    this.updateHeaderActionStates(this.controller.getSnapshot());
  }

  private handleHeaderTrigger(view: MarkdownView): void {
    const snap = this.controller.getSnapshot();
    const filePath = view.file?.path ?? '';

    if (snap.state !== 'idle' && snap.filePath === filePath) {
      this.playerBar.setCollapsed(this.playerBar.isOpen(), snap);
      this.updateHeaderActionStates(snap);
      return;
    }

    if (view.editor.somethingSelected()) {
      this.readSelection(view);
    } else {
      this.readNote(view);
    }
  }

  private syncHeaderActions(): void {
    const liveViews = new Set<MarkdownView>();
    this.app.workspace.iterateAllLeaves(leaf => {
      if (leaf.view instanceof MarkdownView) {
        liveViews.add(leaf.view);
        if (!this.headerActions.has(leaf.view)) {
          const btn = leaf.view.addAction(WAVEFORM_ICON_ID, 'Read aloud with Cicero', () => {
            this.handleHeaderTrigger(leaf.view as MarkdownView);
          });
          btn.addClass('cicero-header-action');
          this.headerActions.set(leaf.view, btn);
        }
      }
    });

    for (const [view, btn] of this.headerActions.entries()) {
      if (!liveViews.has(view)) {
        btn.remove();
        this.headerActions.delete(view);
      }
    }

    this.updateHeaderActionStates(this.controller.getSnapshot());
  }

  private updateHeaderActionStates(snapshot: PlaybackSnapshot): void {
    const isPlaying = snapshot.state === 'playing' || snapshot.state === 'starting';
    const isActiveSession = snapshot.state !== 'idle';
    const isOpen = isActiveSession && this.playerBar.isOpen();

    for (const [view, btn] of this.headerActions.entries()) {
      const isTarget =
        isActiveSession &&
        (view === this.activePlaybackView || (Boolean(snapshot.filePath) && view.file?.path === snapshot.filePath));

      btn.toggleClass('cicero-header-open', isTarget && isOpen);
      btn.toggleClass('cicero-header-playing', isTarget && isPlaying);
      btn.setAttribute('aria-expanded', String(isTarget && isOpen));

      const label = !isTarget
        ? 'Read aloud with Cicero'
        : isOpen
          ? 'Hide Cicero controls'
          : isPlaying
            ? 'Show Cicero controls (reading)'
            : 'Show Cicero controls (paused)';
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
    }
  }

  private stopIfNoteChanged(nextFilePath: string | null): void {
    const snap = this.controller.getSnapshot();
    if (!snap.filePath || snap.state === 'idle') return;
    if (nextFilePath !== snap.filePath) {
      this.stopPlayback();
    }
  }

  private stopPlayback(): void {
    this.controller.stop();
    this.activePlaybackView = null;
    this.highlightBridge.setTargetContainer(null);
    this.lastFollowedSegmentIndex = -1;
    this.playerBar.unmount();
    this.updateHeaderActionStates(this.controller.getSnapshot());
  }

  private cycleNarrationChunking(): void {
    const order: NarrationChunking[] = NARRATION_CHUNKING_OPTIONS;
    const next = order[(order.indexOf(this.settings.narrationChunking) + 1) % order.length];
    this.settings.narrationChunking = next;
    this.controller.setChunking(next);
    void this.saveSettings();
    const labels: Record<NarrationChunking, string> = {
      sentence: 'one sentence per utterance',
      group: 'up to three sentences per utterance',
      paragraph: 'one paragraph per utterance',
    };
    new Notice(`Narration: ${labels[next]}. Press play to hear it.`);
  }

  private handleSnapshot(snapshot: PlaybackSnapshot): void {
    if (snapshot.state === 'error' && this.lastSnapshotState !== 'error' && snapshot.errorMessage) {
      new Notice(snapshot.errorMessage);
    }
    this.lastSnapshotState = snapshot.state;
    this.playerBar.update(snapshot);
    this.updateHeaderActionStates(snapshot);

    if (
      snapshot.state === 'idle' ||
      snapshot.state === 'completed' ||
      snapshot.state === 'error' ||
      !snapshot.highlightValid ||
      !snapshot.currentSegment ||
      this.settings.highlightStyle === 'off'
    ) {
      this.highlightBridge.clearAll();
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
      snapshot.state !== 'paused' &&
      snapshot.currentIndex !== this.lastFollowedSegmentIndex;

    if (shouldFollow) {
      this.lastFollowedSegmentIndex = snapshot.currentIndex;
    }

    this.highlightBridge.applyHighlight(
      { sentence: sentenceRange, word: wordRange },
      shouldFollow ? sentenceRange : null,
    );
  }
}
