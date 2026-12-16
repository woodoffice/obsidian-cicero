import { App, Modal, Notice, Platform } from 'obsidian';

interface VoiceRecord {
  name: string;
  lang: string;
  voiceURI: string;
  localService: boolean;
  default: boolean;
}

interface EnvProbe {
  platform: string;
  hardwareConcurrency: number | null;
  speechSynthesis: boolean;
  speechSynthesisUtterance: boolean;
  intlSegmenter: boolean;
  webAssembly: boolean;
  sharedArrayBuffer: boolean;
  crossOriginIsolated: boolean;
  webGpuPresent: boolean;
  webGpuAdapter: string;
  audioContext: boolean;
}

const SHORT_TEXT =
  'Cicero reads your notes on this device. Pause, resume, and boundary events should appear in the log below.';

const LONG_TEXT = [
  'This is a long single-utterance test for Cicero.',
  'In some desktop browsers and Electron shells, a single Web Speech utterance stops unexpectedly after about fifteen seconds unless text is split into shorter sentences.',
  'We are reading several continuous sentences in one utterance to measure whether playback reaches the end event cleanly or cuts off mid-sentence.',
  'Listen for whether the voice continues steadily through the middle of this paragraph and finishes the final sentence without stalling.',
  'Notice also whether word or sentence boundary events continue arriving throughout the entire utterance, or whether they stop early.',
  'If playback stops before this final sentence, record the elapsed seconds shown in the event log so we can design our sentence queue accordingly.',
  'This is the final sentence of the long utterance test. End of passage.',
].join(' ');

export class DiagnosticsModal extends Modal {
  private readonly logs: string[] = [];
  private voices: SpeechSynthesisVoice[] = [];
  private initialVoiceCount = 0;
  private voicesChangedCount = 0;
  private selectedVoiceUri = '';
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private utteranceStartedAt: number | null = null;
  private boundaryWordCount = 0;
  private boundarySentenceCount = 0;
  private boundaryOtherCount = 0;

  private envProbe: EnvProbe = this.collectSyncEnv();
  private summaryEl: HTMLElement | null = null;
  private voiceSelectEl: HTMLSelectElement | null = null;
  private voiceSummaryEl: HTMLElement | null = null;
  private logEl: HTMLTextAreaElement | null = null;

  private readonly onVoicesChanged = (): void => {
    this.voicesChangedCount += 1;
    const count = this.refreshVoices(false);
    this.log(`voiceschanged #${this.voicesChangedCount}: ${count} voices`);
  };

  private readonly onVisibilityChange = (): void => {
    const synth = this.getSynth();
    const state = synth
      ? `speaking=${synth.speaking} paused=${synth.paused} pending=${synth.pending}`
      : 'no speechSynthesis';
    this.log(`visibilitychange: ${document.visibilityState} (${state})`);
  };

  constructor(app: App) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('cicero-diag');

    contentEl.createEl('h2', { text: 'Cicero diagnostics (phase 0)' });
    contentEl.createEl('p', {
      cls: 'cicero-diag-note',
      text: 'Runs on-device web speech and WebView checks. Nothing is sent over the network.',
    });

    this.summaryEl = contentEl.createDiv({ cls: 'cicero-diag-section' });
    this.renderEnvSummary();
    void this.probeWebGpuAdapter();

    const voiceSection = contentEl.createDiv({ cls: 'cicero-diag-section' });
    voiceSection.createEl('h3', { text: 'System voices' });
    this.voiceSummaryEl = voiceSection.createEl('p', { cls: 'cicero-diag-meta' });

    const voiceRow = voiceSection.createDiv({ cls: 'cicero-diag-row' });
    this.voiceSelectEl = voiceRow.createEl('select', { cls: 'cicero-diag-select' });
    this.voiceSelectEl.addEventListener('change', () => {
      this.selectedVoiceUri = this.voiceSelectEl?.value ?? '';
      this.log(`Selected voice: ${this.selectedVoiceUri || '(default)'}`);
    });

    const refreshBtn = voiceRow.createEl('button', { text: 'Refresh voices' });
    refreshBtn.addEventListener('click', () => {
      const count = this.refreshVoices(true);
      this.log(`Manual refresh: ${count} voices`);
    });

    const controlsSection = contentEl.createDiv({ cls: 'cicero-diag-section' });
    controlsSection.createEl('h3', { text: 'Playback tests' });
    const btnRow = controlsSection.createDiv({ cls: 'cicero-diag-buttons' });

    this.addButton(btnRow, 'Speak short', () => this.speakText(SHORT_TEXT, 'short'));
    this.addButton(btnRow, 'Speak long (~65s)', () => this.speakText(LONG_TEXT, 'long'));
    this.addButton(btnRow, 'Pause', () => this.pauseSpeech());
    this.addButton(btnRow, 'Resume', () => this.resumeSpeech());
    this.addButton(btnRow, 'Cancel', () => this.cancelSpeech());

    const logSection = contentEl.createDiv({ cls: 'cicero-diag-section' });
    const logHeader = logSection.createDiv({ cls: 'cicero-diag-row' });
    logHeader.createEl('h3', { text: 'Event log' });

    const copyBtn = logHeader.createEl('button', { cls: 'mod-cta', text: 'Copy report' });
    copyBtn.addEventListener('click', () => {
      void this.copyReport();
    });

    const clearBtn = logHeader.createEl('button', { text: 'Clear log' });
    clearBtn.addEventListener('click', () => {
      this.logs.length = 0;
      this.renderLog();
    });

    this.logEl = logSection.createEl('textarea', { cls: 'cicero-diag-log' });
    this.logEl.readOnly = true;
    this.logEl.rows = 12;

    const synth = this.getSynth();
    if (synth) {
      this.initialVoiceCount = synth.getVoices().length;
      this.log(`Initial getVoices() count: ${this.initialVoiceCount}`);
      this.refreshVoices(false);
      synth.addEventListener('voiceschanged', this.onVoicesChanged);
    } else {
      this.log('window.speechSynthesis is not available.');
      this.renderVoiceList();
    }

    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  onClose(): void {
    const synth = this.getSynth();
    if (synth) {
      synth.removeEventListener('voiceschanged', this.onVoicesChanged);
      synth.cancel();
    }
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.activeUtterance = null;
    this.contentEl.empty();
  }

  private getSynth(): SpeechSynthesis | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return null;
    }
    return window.speechSynthesis;
  }

  private collectSyncEnv(): EnvProbe {
    const platformTags: string[] = [];
    if (Platform.isDesktopApp) platformTags.push('desktop');
    if (Platform.isMobileApp) platformTags.push('mobile');
    if (Platform.isMacOS) platformTags.push('macOS');
    if (Platform.isIosApp) platformTags.push('iOS');
    if (Platform.isAndroidApp) platformTags.push('Android');

    const nav = navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown> } };
    const win = window as Window & { webkitAudioContext?: unknown; crossOriginIsolated?: boolean };

    return {
      platform: platformTags.join(', ') || 'unknown',
      hardwareConcurrency: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null,
      speechSynthesis: typeof window !== 'undefined' && 'speechSynthesis' in window,
      speechSynthesisUtterance: typeof SpeechSynthesisUtterance !== 'undefined',
      intlSegmenter: typeof Intl !== 'undefined' && 'Segmenter' in Intl,
      webAssembly: typeof WebAssembly !== 'undefined',
      sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
      crossOriginIsolated: win.crossOriginIsolated === true,
      webGpuPresent: Boolean(nav.gpu),
      webGpuAdapter: nav.gpu ? 'checking…' : 'unavailable',
      audioContext: typeof AudioContext !== 'undefined' || typeof win.webkitAudioContext !== 'undefined',
    };
  }

  private async probeWebGpuAdapter(): Promise<void> {
    const nav = navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown> } };
    if (!nav.gpu?.requestAdapter) {
      this.envProbe.webGpuAdapter = 'unavailable';
      this.renderEnvSummary();
      return;
    }
    try {
      const adapter = await nav.gpu.requestAdapter();
      this.envProbe.webGpuAdapter = adapter ? 'available' : 'null adapter';
    } catch (err) {
      this.envProbe.webGpuAdapter = `error: ${err instanceof Error ? err.message : String(err)}`;
    }
    this.renderEnvSummary();
  }

  private renderEnvSummary(): void {
    if (!this.summaryEl) return;
    this.summaryEl.empty();
    this.summaryEl.createEl('h3', { text: 'Environment' });
    const list = this.summaryEl.createEl('ul', { cls: 'cicero-diag-list' });
    const items: [string, string][] = [
      ['Platform', this.envProbe.platform],
      ['Web Speech API', `${this.envProbe.speechSynthesis ? 'yes' : 'no'} (utterance: ${this.envProbe.speechSynthesisUtterance ? 'yes' : 'no'})`],
      ['Intl.Segmenter', this.envProbe.intlSegmenter ? 'yes' : 'no'],
      ['WASM / AudioContext', `${this.envProbe.webAssembly ? 'yes' : 'no'} / ${this.envProbe.audioContext ? 'yes' : 'no'}`],
      ['SharedArrayBuffer / COI', `${this.envProbe.sharedArrayBuffer ? 'yes' : 'no'} / ${this.envProbe.crossOriginIsolated ? 'yes' : 'no'}`],
      ['WebGPU', `${this.envProbe.webGpuPresent ? 'present' : 'absent'} (${this.envProbe.webGpuAdapter})`],
    ];
    for (const [label, value] of items) {
      const li = list.createEl('li');
      li.createEl('strong', { text: `${label}: ` });
      li.appendText(value);
    }
  }

  private refreshVoices(preserveSelection: boolean): number {
    const synth = this.getSynth();
    if (!synth) return 0;
    this.voices = synth.getVoices();
    if (!preserveSelection || !this.selectedVoiceUri) {
      const preferred =
        this.voices.find(v => /enhanced|premium/i.test(v.name) && v.lang.toLowerCase().startsWith('en')) ??
        this.voices.find(v => v.default) ??
        this.voices.find(v => v.lang.toLowerCase().startsWith('en')) ??
        this.voices[0];
      this.selectedVoiceUri = preferred?.voiceURI ?? '';
    }
    this.renderVoiceList();
    return this.voices.length;
  }

  private renderVoiceList(): void {
    if (this.voiceSummaryEl) {
      const localCount = this.voices.filter(v => v.localService).length;
      const enhanced = this.voices.filter(v => /enhanced|premium/i.test(`${v.name} ${v.voiceURI}`));
      const enhancedNames = enhanced.map(v => `${v.name} (${v.lang})`).join(', ');
      this.voiceSummaryEl.setText(
        `Total: ${this.voices.length} (local: ${localCount}, voiceschanged: ${this.voicesChangedCount}). ` +
          `Enhanced/Premium detected: ${enhanced.length}${enhanced.length ? ` — ${enhancedNames}` : ''}.`,
      );
    }

    if (!this.voiceSelectEl) return;
    this.voiceSelectEl.empty();

    const defaultOpt = this.voiceSelectEl.createEl('option', { value: '', text: 'System default' });
    defaultOpt.selected = !this.selectedVoiceUri;

    for (const voice of this.voices) {
      const tag = voice.localService ? 'local' : 'remote';
      const opt = this.voiceSelectEl.createEl('option', {
        value: voice.voiceURI,
        text: `${voice.name} (${voice.lang}, ${tag})`,
      });
      if (voice.voiceURI === this.selectedVoiceUri) {
        opt.selected = true;
      }
    }
  }

  private speakText(text: string, label: string): void {
    const synth = this.getSynth();
    if (!synth) {
      this.log('Cannot speak: speechSynthesis unavailable.');
      return;
    }

    synth.cancel();
    this.boundaryWordCount = 0;
    this.boundarySentenceCount = 0;
    this.boundaryOtherCount = 0;

    const utterance = new SpeechSynthesisUtterance(text);
    const voice = this.voices.find(v => v.voiceURI === this.selectedVoiceUri);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }

    this.activeUtterance = utterance;
    this.utteranceStartedAt = Date.now();
    this.log(`speak(${label}) voice=${voice ? `${voice.name} [${voice.lang}]` : 'default'} chars=${text.length}`);

    utterance.onstart = () => {
      this.log(`event: start (${label}, +${this.elapsedMs()}ms)`);
    };

    utterance.onboundary = event => {
      const kind = event.name || 'unknown';
      if (kind === 'word') this.boundaryWordCount += 1;
      else if (kind === 'sentence') this.boundarySentenceCount += 1;
      else this.boundaryOtherCount += 1;

      const total = this.boundaryWordCount + this.boundarySentenceCount + this.boundaryOtherCount;
      if (total <= 5 || total % 25 === 0) {
        const snippet = text.slice(event.charIndex, event.charIndex + Math.max(event.charLength || 12, 12)).trim();
        this.log(`event: boundary(${kind}) #${total} idx=${event.charIndex} len=${event.charLength ?? 0} "${snippet}"`);
      }
    };

    utterance.onpause = () => {
      this.log(`event: pause (+${this.elapsedMs()}ms)`);
    };

    utterance.onresume = () => {
      this.log(`event: resume (+${this.elapsedMs()}ms)`);
    };

    utterance.onend = () => {
      this.log(
        `event: end (${label}, +${this.elapsedMs()}ms, boundaries: word=${this.boundaryWordCount}, sentence=${this.boundarySentenceCount}, other=${this.boundaryOtherCount})`,
      );
      if (this.activeUtterance === utterance) {
        this.activeUtterance = null;
      }
    };

    utterance.onerror = event => {
      this.log(`event: error (${label}, +${this.elapsedMs()}ms) error=${event.error}`);
      if (this.activeUtterance === utterance) {
        this.activeUtterance = null;
      }
    };

    synth.speak(utterance);
  }

  private pauseSpeech(): void {
    const synth = this.getSynth();
    if (!synth) return;
    this.log(`action: pause (before: speaking=${synth.speaking}, paused=${synth.paused})`);
    synth.pause();
    this.log(`action: pause (after: speaking=${synth.speaking}, paused=${synth.paused})`);
  }

  private resumeSpeech(): void {
    const synth = this.getSynth();
    if (!synth) return;
    this.log(`action: resume (before: speaking=${synth.speaking}, paused=${synth.paused})`);
    synth.resume();
    this.log(`action: resume (after: speaking=${synth.speaking}, paused=${synth.paused})`);
  }

  private cancelSpeech(): void {
    const synth = this.getSynth();
    if (!synth) return;
    this.log(`action: cancel (before: speaking=${synth.speaking}, paused=${synth.paused})`);
    synth.cancel();
    this.activeUtterance = null;
    this.log(`action: cancel (after: speaking=${synth.speaking}, paused=${synth.paused})`);
  }

  private elapsedMs(): number {
    return this.utteranceStartedAt ? Date.now() - this.utteranceStartedAt : 0;
  }

  private log(message: string): void {
    const time = new Date().toISOString().slice(11, 23);
    this.logs.push(`[${time}] ${message}`);
    this.renderLog();
  }

  private renderLog(): void {
    if (!this.logEl) return;
    this.logEl.value = this.logs.join('\n');
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  private addButton(container: HTMLElement, text: string, onClick: () => void): void {
    const btn = container.createEl('button', { text });
    btn.addEventListener('click', onClick);
  }

  private buildReport(): string {
    const voiceRecords: VoiceRecord[] = this.voices.map(v => ({
      name: v.name,
      lang: v.lang,
      voiceURI: v.voiceURI,
      localService: v.localService,
      default: v.default,
    }));

    const enhanced = voiceRecords.filter(v => /enhanced|premium/i.test(`${v.name} ${v.voiceURI}`));

    return [
      '# Cicero Phase 0 diagnostic report',
      '',
      `Generated: ${new Date().toISOString()}`,
      '',
      '## Environment',
      '```json',
      JSON.stringify(this.envProbe, null, 2),
      '```',
      '',
      '## Voices summary',
      `- Initial getVoices() count: ${this.initialVoiceCount}`,
      `- voiceschanged events: ${this.voicesChangedCount}`,
      `- Current total: ${voiceRecords.length}`,
      `- Local voices (localService=true): ${voiceRecords.filter(v => v.localService).length}`,
      `- Enhanced/Premium matches: ${enhanced.length}`,
      '',
      '## Voices list',
      '```json',
      JSON.stringify(voiceRecords, null, 2),
      '```',
      '',
      '## Event log',
      '```',
      this.logs.join('\n'),
      '```',
      '',
    ].join('\n');
  }

  private async copyReport(): Promise<void> {
    const report = this.buildReport();
    try {
      await navigator.clipboard.writeText(report);
      new Notice('Cicero diagnostic report copied to clipboard.');
    } catch {
      if (this.logEl) {
        this.logEl.value = report;
        this.logEl.select();
      }
      new Notice('Clipboard unavailable; full report placed in log box.');
    }
  }
}
