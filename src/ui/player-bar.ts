import { setIcon } from 'obsidian';
import { VoiceInfo } from '../engine/types';
import { PlaybackSnapshot } from '../playback/controller';

export interface PlayerBarCallbacks {
  onTogglePlayPause: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onStop: () => void;
  onRateChange: (rate: number) => void;
  onVoiceChange: (voiceId: string) => void;
  onRestartAfterEdit: () => void;
  onDismissEditNotice: () => void;
}

const SPEED_OPTIONS = [0.75, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0];

export class PlayerBar {
  private readonly callbacks: PlayerBarCallbacks;
  private containerEl: HTMLElement | null = null;
  private hostEl: HTMLElement | null = null;

  private prevBtn: HTMLButtonElement | null = null;
  private playPauseBtn: HTMLButtonElement | null = null;
  private nextBtn: HTMLButtonElement | null = null;
  private progressEl: HTMLElement | null = null;
  private speedSelect: HTMLSelectElement | null = null;
  private voiceSelect: HTMLSelectElement | null = null;
  private editBannerEl: HTMLElement | null = null;

  private voices: VoiceInfo[] = [];

  constructor(callbacks: PlayerBarCallbacks) {
    this.callbacks = callbacks;
  }

  mount(hostEl: HTMLElement): void {
    if (this.hostEl === hostEl && this.containerEl) return;
    this.unmount();

    this.hostEl = hostEl;
    const bar = hostEl.createDiv({ cls: 'cicero-player' });
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Cicero audio player');
    this.containerEl = bar;

    this.editBannerEl = bar.createDiv({ cls: 'cicero-player-edit-banner cicero-hidden' });
    this.editBannerEl.createSpan({ text: 'Note changed while reading.' });
    const restartBtn = this.editBannerEl.createEl('button', {
      cls: 'cicero-player-text-btn mod-cta',
      text: 'Restart',
    });
    restartBtn.addEventListener('click', () => this.callbacks.onRestartAfterEdit());
    const dismissBtn = this.editBannerEl.createEl('button', {
      cls: 'cicero-player-text-btn',
      text: 'Dismiss',
    });
    dismissBtn.addEventListener('click', () => this.callbacks.onDismissEditNotice());

    const mainRow = bar.createDiv({ cls: 'cicero-player-row' });

    const transport = mainRow.createDiv({ cls: 'cicero-player-transport' });
    this.prevBtn = this.createIconButton(transport, 'skip-back', 'Previous sentence', () =>
      this.callbacks.onPrevious(),
    );
    this.playPauseBtn = this.createIconButton(transport, 'play', 'Play or pause', () =>
      this.callbacks.onTogglePlayPause(),
    );
    this.playPauseBtn.addClass('cicero-player-primary');
    this.nextBtn = this.createIconButton(transport, 'skip-forward', 'Next sentence', () =>
      this.callbacks.onNext(),
    );
    this.createIconButton(transport, 'square', 'Stop reading', () =>
      this.callbacks.onStop(),
    );

    this.progressEl = mainRow.createDiv({ cls: 'cicero-player-progress' });
    this.progressEl.setAttribute('aria-live', 'polite');

    const controls = mainRow.createDiv({ cls: 'cicero-player-controls' });

    this.speedSelect = controls.createEl('select', {
      cls: 'cicero-player-select cicero-player-speed',
      attr: { 'aria-label': 'Reading speed' },
    });
    for (const rate of SPEED_OPTIONS) {
      this.speedSelect.createEl('option', {
        value: String(rate),
        text: `${rate}×`,
      });
    }
    this.speedSelect.addEventListener('change', () => {
      const parsed = Number.parseFloat(this.speedSelect?.value ?? '1');
      if (Number.isFinite(parsed)) {
        this.callbacks.onRateChange(parsed);
      }
    });

    this.voiceSelect = controls.createEl('select', {
      cls: 'cicero-player-select cicero-player-voice',
      attr: { 'aria-label': 'Voice' },
    });
    this.voiceSelect.addEventListener('change', () => {
      this.callbacks.onVoiceChange(this.voiceSelect?.value ?? '');
    });

    this.renderVoices();
  }

  setVoices(voices: VoiceInfo[]): void {
    this.voices = voices;
    this.renderVoices();
  }

  update(snapshot: PlaybackSnapshot): void {
    if (!this.containerEl) return;

    const visible = snapshot.state !== 'idle' || snapshot.editedMidRead;
    this.containerEl.toggleClass('cicero-hidden', !visible);
    if (!visible) return;

    if (this.editBannerEl) {
      this.editBannerEl.toggleClass('cicero-hidden', !snapshot.editedMidRead);
    }

    const isPlaying = snapshot.state === 'playing' || snapshot.state === 'starting';
    if (this.playPauseBtn) {
      this.playPauseBtn.empty();
      setIcon(this.playPauseBtn, isPlaying ? 'pause' : 'play');
      this.playPauseBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
      this.playPauseBtn.setAttribute('title', isPlaying ? 'Pause' : 'Play');
    }

    if (this.prevBtn) {
      this.prevBtn.disabled = snapshot.totalSegments === 0 || snapshot.currentIndex <= 0;
    }
    if (this.nextBtn) {
      this.nextBtn.disabled =
        snapshot.totalSegments === 0 || snapshot.currentIndex + 1 >= snapshot.totalSegments;
    }

    if (this.progressEl) {
      if (snapshot.state === 'error') {
        this.progressEl.setText(snapshot.errorMessage ?? 'Unable to read aloud.');
      } else if (snapshot.editedMidRead) {
        this.progressEl.setText('Stopped');
      } else if (snapshot.state === 'completed') {
        this.progressEl.setText(`Finished (${snapshot.totalSegments} sentences)`);
      } else if (snapshot.totalSegments > 0) {
        const prefix = snapshot.state === 'paused' ? 'Paused · ' : '';
        this.progressEl.setText(
          `${prefix}Sentence ${snapshot.currentIndex + 1} of ${snapshot.totalSegments}`,
        );
      } else {
        this.progressEl.setText('');
      }
    }

    if (this.speedSelect) {
      const closest = findClosestSpeed(snapshot.rate);
      if (this.speedSelect.value !== String(closest)) {
        this.speedSelect.value = String(closest);
      }
    }

    if (this.voiceSelect && snapshot.activeVoice) {
      if (this.voiceSelect.value !== snapshot.activeVoice.id) {
        this.voiceSelect.value = snapshot.activeVoice.id;
      }
    }
  }

  unmount(): void {
    this.containerEl?.remove();
    this.containerEl = null;
    this.hostEl = null;
    this.prevBtn = null;
    this.playPauseBtn = null;
    this.nextBtn = null;
    this.progressEl = null;
    this.speedSelect = null;
    this.voiceSelect = null;
    this.editBannerEl = null;
  }

  private renderVoices(): void {
    if (!this.voiceSelect) return;
    const prevValue = this.voiceSelect.value;
    this.voiceSelect.empty();

    if (this.voices.length === 0) {
      this.voiceSelect.createEl('option', { value: '', text: 'System default' });
      return;
    }

    const premium = this.voices.filter(v => v.quality === 'premium' || v.quality === 'enhanced');
    const standard = this.voices.filter(v => v.quality === 'standard');

    if (premium.length > 0) {
      const group = this.voiceSelect.createEl('optgroup', { attr: { label: 'Premium and Enhanced' } });
      for (const v of premium) {
        group.createEl('option', { value: v.id, text: `${v.name} (${v.lang})` });
      }
    }

    if (standard.length > 0) {
      const group = this.voiceSelect.createEl('optgroup', { attr: { label: 'Standard voices' } });
      for (const v of standard) {
        group.createEl('option', { value: v.id, text: `${v.name} (${v.lang})` });
      }
    }

    if (prevValue) {
      this.voiceSelect.value = prevValue;
    }
  }

  private createIconButton(
    parent: HTMLElement,
    icon: string,
    label: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = parent.createEl('button', {
      cls: 'cicero-player-btn clickable-icon',
      attr: { 'aria-label': label, title: label },
    });
    setIcon(btn, icon);
    btn.addEventListener('click', onClick);
    return btn;
  }
}

function findClosestSpeed(rate: number): number {
  let best = SPEED_OPTIONS[0];
  let bestDiff = Math.abs(rate - best);
  for (const opt of SPEED_OPTIONS) {
    const diff = Math.abs(rate - opt);
    if (diff < bestDiff) {
      best = opt;
      bestDiff = diff;
    }
  }
  return best;
}
