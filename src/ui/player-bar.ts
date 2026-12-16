import { setIcon } from 'obsidian';
import { PlaybackSnapshot } from '../playback/controller';

export interface PlayerBarCallbacks {
  onTogglePlayPause: () => void;
  onStop: () => void;
  onRateChange: (rate: number) => void;
  onRestartAfterEdit: () => void;
  onDismissEditNotice: () => void;
}

export class PlayerBar {
  private readonly callbacks: PlayerBarCallbacks;
  private containerEl: HTMLElement | null = null;
  private hostEl: HTMLElement | null = null;

  private playPauseBtn: HTMLButtonElement | null = null;
  private speedBtn: HTMLButtonElement | null = null;
  private speedPopoverEl: HTMLElement | null = null;
  private speedSliderEl: HTMLInputElement | null = null;
  private editRowEl: HTMLElement | null = null;
  private controlsRowEl: HTMLElement | null = null;
  private speedPopoverOpen = false;

  constructor(callbacks: PlayerBarCallbacks) {
    this.callbacks = callbacks;
  }

  mount(hostEl: HTMLElement): void {
    if (this.hostEl === hostEl && this.containerEl) return;
    this.unmount();

    this.hostEl = hostEl;
    const dock = hostEl.createDiv({ cls: 'cicero-dock cicero-hidden' });
    dock.setAttribute('role', 'region');
    dock.setAttribute('aria-label', 'Cicero player');
    this.containerEl = dock;

    const pill = dock.createDiv({ cls: 'cicero-pill' });

    // Inline speed slider popover (toggled by clicking the speed label)
    this.speedPopoverEl = pill.createDiv({ cls: 'cicero-speed-popover cicero-hidden' });
    this.speedSliderEl = this.speedPopoverEl.createEl('input', {
      cls: 'cicero-speed-slider',
      attr: {
        type: 'range',
        min: '0.5',
        max: '2.0',
        step: '0.05',
        'aria-label': 'Reading speed',
      },
    });
    this.speedSliderEl.addEventListener('input', () => {
      const value = Number.parseFloat(this.speedSliderEl?.value ?? '1');
      if (Number.isFinite(value) && this.speedBtn) {
        this.speedBtn.setText(formatSpeed(value));
      }
    });
    this.speedSliderEl.addEventListener('change', () => {
      const value = Number.parseFloat(this.speedSliderEl?.value ?? '1');
      if (Number.isFinite(value)) {
        this.callbacks.onRateChange(value);
      }
    });

    // Main quiet controls: Play/Pause, Speed, and subtle Stop/Close
    this.controlsRowEl = pill.createDiv({ cls: 'cicero-pill-row' });

    this.playPauseBtn = this.controlsRowEl.createEl('button', {
      cls: 'cicero-pill-btn clickable-icon',
      attr: { 'aria-label': 'Play or pause', title: 'Play or pause' },
    });
    setIcon(this.playPauseBtn, 'play');
    this.playPauseBtn.addEventListener('click', () => this.callbacks.onTogglePlayPause());

    this.speedBtn = this.controlsRowEl.createEl('button', {
      cls: 'cicero-pill-speed',
      text: '1.0×',
      attr: { 'aria-label': 'Reading speed', title: 'Adjust reading speed' },
    });
    this.speedBtn.addEventListener('click', () => {
      this.speedPopoverOpen = !this.speedPopoverOpen;
      this.speedPopoverEl?.toggleClass('cicero-hidden', !this.speedPopoverOpen);
    });

    const closeBtn = this.controlsRowEl.createEl('button', {
      cls: 'cicero-pill-btn cicero-pill-close clickable-icon',
      attr: { 'aria-label': 'Stop reading', title: 'Stop reading' },
    });
    setIcon(closeBtn, 'x');
    closeBtn.addEventListener('click', () => this.callbacks.onStop());

    // Quiet mid-read edit state
    this.editRowEl = pill.createDiv({ cls: 'cicero-pill-row cicero-hidden' });
    this.editRowEl.createSpan({ cls: 'cicero-pill-note', text: 'Note edited' });
    const restartBtn = this.editRowEl.createEl('button', {
      cls: 'cicero-pill-action',
      text: 'Restart',
    });
    restartBtn.addEventListener('click', () => this.callbacks.onRestartAfterEdit());
    const dismissBtn = this.editRowEl.createEl('button', {
      cls: 'cicero-pill-btn cicero-pill-close clickable-icon',
      attr: { 'aria-label': 'Dismiss', title: 'Dismiss' },
    });
    setIcon(dismissBtn, 'x');
    dismissBtn.addEventListener('click', () => this.callbacks.onDismissEditNotice());
  }

  update(snapshot: PlaybackSnapshot): void {
    if (!this.containerEl) return;

    const visible = snapshot.state !== 'idle' || snapshot.editedMidRead;
    this.containerEl.toggleClass('cicero-hidden', !visible);
    if (!visible) {
      this.speedPopoverOpen = false;
      this.speedPopoverEl?.addClass('cicero-hidden');
      return;
    }

    const showEdit = snapshot.editedMidRead;
    this.editRowEl?.toggleClass('cicero-hidden', !showEdit);
    this.controlsRowEl?.toggleClass('cicero-hidden', showEdit);
    if (showEdit) {
      this.speedPopoverOpen = false;
      this.speedPopoverEl?.addClass('cicero-hidden');
      return;
    }

    const isPlaying = snapshot.state === 'playing' || snapshot.state === 'starting';
    if (this.playPauseBtn) {
      this.playPauseBtn.empty();
      setIcon(this.playPauseBtn, isPlaying ? 'pause' : 'play');
      this.playPauseBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
      this.playPauseBtn.setAttribute('title', isPlaying ? 'Pause' : 'Play');
    }

    if (this.speedBtn) {
      this.speedBtn.setText(formatSpeed(snapshot.rate));
    }

    if (this.speedSliderEl && document.activeElement !== this.speedSliderEl) {
      this.speedSliderEl.value = String(snapshot.rate);
    }
  }

  unmount(): void {
    this.containerEl?.remove();
    this.containerEl = null;
    this.hostEl = null;
    this.playPauseBtn = null;
    this.speedBtn = null;
    this.speedPopoverEl = null;
    this.speedSliderEl = null;
    this.editRowEl = null;
    this.controlsRowEl = null;
    this.speedPopoverOpen = false;
  }
}

function formatSpeed(rate: number): string {
  const rounded = Math.round(rate * 100) / 100;
  return `${rounded.toFixed(rounded % 1 === 0 ? 1 : 2).replace(/0$/, '')}×`;
}
