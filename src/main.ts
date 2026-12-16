import { Plugin } from 'obsidian';
import { DiagnosticsModal } from './diagnostics-modal';

export default class CiceroPlugin extends Plugin {
  onload(): void {
    this.addRibbonIcon('volume-2', 'Open Cicero diagnostics', () => {
      new DiagnosticsModal(this.app).open();
    });

    this.addCommand({
      id: 'open-diagnostics',
      name: 'Open diagnostics',
      callback: () => {
        new DiagnosticsModal(this.app).open();
      },
    });
  }

  onunload(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }
}
