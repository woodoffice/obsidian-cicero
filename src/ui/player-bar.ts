import { Menu, setIcon } from 'obsidian';
import { PlaybackSnapshot } from '../playback/controller';
import { SPEED_OPTIONS, formatSpeed } from '../settings-helpers';

export { SPEED_OPTIONS, formatSpeed };

export interface PlayerBarCallbacks {
  onTogglePlayPause: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onStop: () => void;
  onRateChange: (rate: number) => void;
  onResumeFollow?: () => void;
}

export class PlayerBar {
  private readonly callbacks: PlayerBarCallbacks;
  private containerEl: HTMLElement | null = null;
  private hostContainerEl: HTMLElement | null = null;

  private playPauseBtn: HTMLButtonElement | null = null;
  private prevBtn: HTMLButtonElement | null = null;
  private nextBtn: HTMLButtonElement | null = null;
  private speedBtn: HTMLButtonElement | null = null;
  private speedLabelEl: HTMLElement | null = null;
  private progressEl: HTMLElement | null = null;
  private currentRate = 1.0;

  constructor(callbacks: PlayerBarCallbacks) {
    this.callbacks = callbacks;
  }

  /**
   * Mounts the reading toolbar inside `viewContainerEl`, directly before `viewContentEl`
   * (immediately beneath Obsidian's note header toolbar).
   */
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

    // Left group: transport + reading speed
    const leftGroup = toolbar.createDiv({ cls: 'cicero-toolbar-left' });

    const transportGroup = leftGroup.createDiv({ cls: 'cicero-toolbar-group' });
    this.playPauseBtn = this.createIconButton(transportGroup, 'circle-play', 'Play', () =>
      this.callbacks.onTogglePlayPause(),
    );
    this.prevBtn = this.createIconButton(transportGroup, 'skip-back', 'Previous sentence', () =>
      this.callbacks.onPrevious(),
    );
    this.nextBtn = this.createIconButton(transportGroup, 'skip-forward', 'Next sentence', () =>
      this.callbacks.onNext(),
    );

    this.speedBtn = leftGroup.createEl('button', {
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

    // Flexible spacer
    toolbar.createDiv({ cls: 'cicero-toolbar-spacer' });

    // Right group: sentence progress + close
    const rightGroup = toolbar.createDiv({ cls: 'cicero-toolbar-right' });

    this.progressEl = rightGroup.createEl('button', {
      cls: 'cicero-progress',
      attr: {
        type: 'button',
        'aria-live': 'polite',
        'aria-label': 'Scroll to current sentence',
        title: 'Scroll to current sentence',
      },
    });
    this.progressEl.addEventListener('click', () => this.callbacks.onResumeFollow?.());

    this.createIconButton(rightGroup, 'x', 'Close player and stop reading', () =>
      this.callbacks.onStop(),
    );
  }

  update(snapshot: PlaybackSnapshot): void {
    if (!this.containerEl) return;

    const visible = snapshot.state !== 'idle';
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
    if (this.nextBtn) {
      this.nextBtn.disabled =
        snapshot.totalSegments === 0 || snapshot.currentIndex + 1 >= snapshot.totalSegments;
    }

    if (this.speedLabelEl) {
      this.speedLabelEl.setText(formatSpeed(snapshot.rate));
    }

    if (this.progressEl) {
      if (snapshot.totalSegments > 0) {
        const current = Math.min(snapshot.currentIndex + 1, snapshot.totalSegments);
        this.progressEl.setText(`${current} / ${snapshot.totalSegments}`);
      } else {
        this.progressEl.setText('');
      }
    }
  }

  unmount(): void {
    this.containerEl?.remove();
    this.containerEl = null;
    this.hostContainerEl = null;
    this.playPauseBtn = null;
    this.prevBtn = null;
    this.nextBtn = null;
    this.speedBtn = null;
    this.speedLabelEl = null;
    this.progressEl = null;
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
  ): HTMLButtonElement {
    const btn = parent.createEl('button', {
      cls: 'cicero-icon-btn clickable-icon',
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
