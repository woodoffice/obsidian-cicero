import { Menu, setIcon } from 'obsidian';
import { PlaybackSnapshot } from '../playback/controller';
import { SPEED_OPTIONS, formatSpeed } from '../settings-helpers';

export { SPEED_OPTIONS, formatSpeed };

export interface PlayerBarCallbacks {
  onPrevious: () => void;
  onRepeat: () => void;
  onTogglePlayPause: () => void;
  onNext: () => void;
  onRateChange: (rate: number) => void;
  onToggleHighlight: () => void;
  onStop: () => void;
}

export class PlayerBar {
  private readonly callbacks: PlayerBarCallbacks;
  private containerEl: HTMLElement | null = null;
  private hostContainerEl: HTMLElement | null = null;

  private prevBtn: HTMLButtonElement | null = null;
  private repeatBtn: HTMLButtonElement | null = null;
  private playPauseBtn: HTMLButtonElement | null = null;
  private nextBtn: HTMLButtonElement | null = null;
  private speedBtn: HTMLButtonElement | null = null;
  private speedLabelEl: HTMLElement | null = null;
  private highlightBtn: HTMLButtonElement | null = null;
  private currentRate = 1.0;
  private highlightEnabled = true;
  private collapsed = false;

  constructor(callbacks: PlayerBarCallbacks) {
    this.callbacks = callbacks;
  }

  mount(viewContainerEl: HTMLElement, viewContentEl: HTMLElement): void {
    if (this.hostContainerEl === viewContainerEl && this.containerEl) return;
    this.unmount();

    this.hostContainerEl = viewContainerEl;

    const toolbar = viewContainerEl.createDiv({
      cls: 'cicero-toolbar cicero-hidden',
      attr: {
        role: 'region',
        'aria-label': 'Cicero reading controls',
      },
    });

    if (viewContentEl.parentElement === viewContainerEl) {
      viewContainerEl.insertBefore(toolbar, viewContentEl);
    } else {
      viewContainerEl.prepend(toolbar);
    }
    this.containerEl = toolbar;

    // Left-aligned control group:
    // Previous · Repeat · Play/Pause · Next · Speed · Highlight toggle
    const group = toolbar.createDiv({ cls: 'cicero-toolbar-controls' });

    const transport = group.createDiv({ cls: 'cicero-toolbar-group' });
    this.prevBtn = this.createIconButton(transport, 'skip-back', 'Previous sentence', () =>
      this.callbacks.onPrevious(),
    );
    this.repeatBtn = this.createIconButton(transport, 'rotate-ccw', 'Repeat sentence', () =>
      this.callbacks.onRepeat(),
    );
    this.playPauseBtn = this.createIconButton(
      transport,
      'circle-play',
      'Play',
      () => this.callbacks.onTogglePlayPause(),
      'cicero-play-btn',
    );
    this.nextBtn = this.createIconButton(transport, 'skip-forward', 'Next sentence', () =>
      this.callbacks.onNext(),
    );

    this.speedBtn = group.createEl('button', {
      cls: 'cicero-speed-btn',
      attr: {
        type: 'button',
        'aria-label': 'Reading speed',
        'aria-haspopup': 'menu',
        title: 'Reading speed',
      },
    });
    this.speedLabelEl = this.speedBtn.createSpan({
      cls: 'cicero-speed-value',
      text: formatSpeed(this.currentRate),
    });
    const chevronEl = this.speedBtn.createSpan({ cls: 'cicero-speed-chevron' });
    setIcon(chevronEl, 'chevron-down');
    this.speedBtn.addEventListener('click', event => {
      event.preventDefault();
      this.openSpeedMenu();
    });

    this.highlightBtn = this.createIconButton(group, 'eye', 'Hide reading highlight', () =>
      this.callbacks.onToggleHighlight(),
    );
    this.renderHighlightButton();

    // Flexible spacer pushing Close to the far right
    toolbar.createDiv({ cls: 'cicero-toolbar-spacer' });

    this.createIconButton(toolbar, 'x', 'Close player and stop reading', () =>
      this.callbacks.onStop(),
    );
  }

  isOpen(): boolean {
    return Boolean(this.containerEl && !this.collapsed && !this.containerEl.hasClass('cicero-hidden'));
  }

  setCollapsed(collapsed: boolean, snapshot: PlaybackSnapshot): void {
    this.collapsed = collapsed;
    this.update(snapshot);
  }

  setHighlightEnabled(enabled: boolean): void {
    this.highlightEnabled = enabled;
    this.renderHighlightButton();
  }

  update(snapshot: PlaybackSnapshot): void {
    if (!this.containerEl) return;

    const visible = snapshot.state !== 'idle' && !this.collapsed;
    this.containerEl.toggleClass('cicero-hidden', !visible);
    if (!visible) return;

    this.currentRate = snapshot.rate;

    const isPlaying = snapshot.state === 'playing' || snapshot.state === 'starting';
    if (this.playPauseBtn) {
      this.playPauseBtn.empty();
      setIcon(this.playPauseBtn, isPlaying ? 'circle-pause' : 'circle-play');
      const label = isPlaying ? 'Pause' : 'Play';
      this.playPauseBtn.setAttribute('aria-label', label);
      this.playPauseBtn.setAttribute('title', label);
    }

    if (this.prevBtn) {
      this.prevBtn.disabled = snapshot.totalSegments === 0 || snapshot.currentIndex <= 0;
    }
    if (this.repeatBtn) {
      this.repeatBtn.disabled = snapshot.totalSegments === 0;
    }
    if (this.nextBtn) {
      this.nextBtn.disabled =
        snapshot.totalSegments === 0 || snapshot.currentIndex + 1 >= snapshot.totalSegments;
    }

    if (this.speedLabelEl) {
      this.speedLabelEl.setText(formatSpeed(snapshot.rate));
    }

    this.renderHighlightButton();
  }

  unmount(): void {
    this.containerEl?.remove();
    this.containerEl = null;
    this.hostContainerEl = null;
    this.prevBtn = null;
    this.repeatBtn = null;
    this.playPauseBtn = null;
    this.nextBtn = null;
    this.speedBtn = null;
    this.speedLabelEl = null;
    this.highlightBtn = null;
    this.collapsed = false;
  }

  private renderHighlightButton(): void {
    if (!this.highlightBtn) return;
    this.highlightBtn.empty();
    setIcon(this.highlightBtn, this.highlightEnabled ? 'eye' : 'eye-off');
    const label = this.highlightEnabled ? 'Hide reading highlight' : 'Show reading highlight';
    this.highlightBtn.setAttribute('aria-label', label);
    this.highlightBtn.setAttribute('title', label);
    this.highlightBtn.setAttribute('aria-pressed', String(this.highlightEnabled));
  }

  private openSpeedMenu(): void {
    if (!this.speedBtn) return;
    const menu = new Menu();
    const active = findClosestSpeed(this.currentRate);

    for (const rate of SPEED_OPTIONS) {
      menu.addItem(item => {
        item
          .setTitle(formatSpeed(rate))
          .setChecked(rate === active)
          .onClick(() => {
            this.callbacks.onRateChange(rate);
          });
      });
    }

    const rect = this.speedBtn.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
  }

  private createIconButton(
    parent: HTMLElement,
    icon: string,
    label: string,
    onClick: () => void,
    extraClass?: string,
  ): HTMLButtonElement {
    const cls = extraClass ? `cicero-icon-btn ${extraClass} clickable-icon` : 'cicero-icon-btn clickable-icon';
    const btn = parent.createEl('button', {
      cls,
      attr: { type: 'button', 'aria-label': label, title: label },
    });
    setIcon(btn, icon);
    btn.addEventListener('click', onClick);
    return btn;
  }
}

function findClosestSpeed(rate: number): number {
  let best: number = SPEED_OPTIONS[0];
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
