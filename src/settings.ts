import { App, Notice, Plugin, PluginSettingTab, Setting, SettingDefinitionItem } from 'obsidian';
import { SpeechEngine, VoiceInfo, VoicePreference, resolveVoice } from './engine/types';
import { ExtractionOptions } from './text/markdown-extractor';
import { SPEED_OPTIONS, formatSpeed } from './ui/player-bar';

export type HighlightStyle = 'sentence-word' | 'sentence' | 'off';

export interface CiceroSettings {
  voiceId: string;
  voiceName: string;
  voiceLang: string;
  speed: number;
  highlightStyle: HighlightStyle;
  followText: boolean;
  skipCode: boolean;
  skipFrontmatter: boolean;
  skipTables: boolean;
  readHeadings: boolean;
}

export const DEFAULT_SETTINGS: CiceroSettings = {
  voiceId: '',
  voiceName: '',
  voiceLang: '',
  speed: 1.0,
  highlightStyle: 'sentence-word',
  followText: true,
  skipCode: true,
  skipFrontmatter: true,
  skipTables: true,
  readHeadings: true,
};

export function toVoicePreference(settings: CiceroSettings): VoicePreference {
  return {
    voiceId: settings.voiceId,
    voiceName: settings.voiceName,
    voiceLang: settings.voiceLang,
  };
}

export function toExtractionOptions(settings: CiceroSettings, baseOffset = 0): ExtractionOptions {
  return {
    skipFrontmatter: settings.skipFrontmatter,
    skipCode: settings.skipCode,
    skipTables: settings.skipTables,
    readHeadings: settings.readHeadings,
    baseOffset,
  };
}

export interface CiceroSettingsHost {
  settings: CiceroSettings;
  engine: SpeechEngine;
  saveSettings(): Promise<void>;
  applyRateChange(rate: number): void;
  applyVoiceChange(voiceId: string): void;
  refreshVoices(): VoiceInfo[];
  previewVoice(sampleText: string): void;
  stopPreview(): void;
}

const DEFAULT_SAMPLE_TEXT =
  'When the sunlight strikes raindrops in the air, they act as a prism and form a rainbow. People look, but no one ever finds it.';

const VOICE_HINT =
  'For higher-quality voices on macOS, open System Settings → Accessibility → Spoken Content → System Voice → Manage Voices and download a Premium or Enhanced voice, then click refresh voices. Some installed voices may not be exposed by the system.';

export class CiceroSettingTab extends PluginSettingTab {
  private readonly host: CiceroSettingsHost;
  private sampleText = DEFAULT_SAMPLE_TEXT;

  constructor(app: App, plugin: CiceroSettingsHost & Plugin) {
    super(app, plugin);
    this.host = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: 'Test voice',
        desc: 'Preview the selected voice with a short passage.',
        render: setting => this.configureTestVoiceSetting(setting),
      },
      {
        name: 'Voice',
        desc: `Choose an on-device voice. Premium and Enhanced voices are listed first. ${VOICE_HINT}`,
        render: setting => this.configureVoiceSetting(setting),
      },
      {
        name: 'Reading speed',
        desc: 'Playback speed multiplier (0.5× to 3.0×).',
        render: setting => this.configureSpeedSetting(setting),
      },
      {
        name: 'Highlight style',
        desc: 'Highlight the text currently being read.',
        render: setting => this.configureHighlightSetting(setting),
      },
      {
        name: 'Follow text',
        desc: 'Keep the active sentence scrolled into view. Pauses automatically if you scroll away.',
        render: setting => this.configureToggleSetting(setting, 'followText'),
      },
      {
        name: 'Skip code blocks',
        desc: 'Skip fenced code blocks and inline code when reading.',
        render: setting => this.configureToggleSetting(setting, 'skipCode'),
      },
      {
        name: 'Skip frontmatter',
        desc: 'Skip YAML properties at the top of a note.',
        render: setting => this.configureToggleSetting(setting, 'skipFrontmatter'),
      },
      {
        name: 'Skip tables',
        desc: 'Skip markdown tables when reading.',
        render: setting => this.configureToggleSetting(setting, 'skipTables'),
      },
      {
        name: 'Read headings',
        desc: 'Speak heading text without hash markers.',
        render: setting => this.configureToggleSetting(setting, 'readHeadings'),
      },
    ];
  }

  display(): void {
    this.renderLegacy();
  }

  private renderLegacy(): void {
    const { containerEl } = this;
    containerEl.empty();

    this.configureTestVoiceSetting(
      new Setting(containerEl)
        .setName('Test voice')
        .setDesc('Preview the selected voice with a short passage.'),
    );

    this.configureVoiceSetting(
      new Setting(containerEl)
        .setName('Voice')
        .setDesc('Choose an on-device voice. Premium and Enhanced voices are listed first.'),
    );

    containerEl.createEl('p', {
      cls: 'cicero-settings-hint',
      text: VOICE_HINT,
    });

    this.configureSpeedSetting(
      new Setting(containerEl)
        .setName('Reading speed')
        .setDesc('Playback speed multiplier (0.5× to 3.0×).'),
    );

    this.configureHighlightSetting(
      new Setting(containerEl)
        .setName('Highlight style')
        .setDesc('Highlight the text currently being read.'),
    );

    this.configureToggleSetting(
      new Setting(containerEl)
        .setName('Follow text')
        .setDesc('Keep the active sentence scrolled into view. Pauses automatically if you scroll away.'),
      'followText',
    );

    this.configureToggleSetting(
      new Setting(containerEl)
        .setName('Skip code blocks')
        .setDesc('Skip fenced code blocks and inline code when reading.'),
      'skipCode',
    );

    this.configureToggleSetting(
      new Setting(containerEl)
        .setName('Skip frontmatter')
        .setDesc('Skip YAML properties at the top of a note.'),
      'skipFrontmatter',
    );

    this.configureToggleSetting(
      new Setting(containerEl)
        .setName('Skip tables')
        .setDesc('Skip markdown tables when reading.'),
      'skipTables',
    );

    this.configureToggleSetting(
      new Setting(containerEl)
        .setName('Read headings')
        .setDesc('Speak heading text without hash markers.'),
      'readHeadings',
    );
  }

  private configureTestVoiceSetting(setting: Setting): void {
    setting.addButton(btn => {
      btn
        .setButtonText('Play')
        .setCta()
        .onClick(() => {
          this.host.previewVoice(this.sampleText.trim() || DEFAULT_SAMPLE_TEXT);
        });
    });

    setting.addButton(btn => {
      btn.setButtonText('Stop').onClick(() => {
        this.host.stopPreview();
      });
    });

    const input = setting.descEl.createEl('textarea', {
      cls: 'cicero-test-input',
      attr: { rows: '3', 'aria-label': 'Sample text for voice preview' },
    });
    input.value = this.sampleText;
    input.addEventListener('input', () => {
      this.sampleText = input.value;
    });
  }

  private configureVoiceSetting(setting: Setting): void {
    let dropdownEl: HTMLSelectElement | null = null;

    const populateDropdown = (voices: VoiceInfo[]): void => {
      if (!dropdownEl) return;
      dropdownEl.empty();
      const resolved = resolveVoice(voices, toVoicePreference(this.host.settings));
      if (voices.length === 0) {
        dropdownEl.createEl('option', { value: '', text: 'System default' });
      } else {
        for (const voice of voices) {
          const tier = voice.quality === 'standard' ? '' : ` · ${voice.quality}`;
          dropdownEl.createEl('option', {
            value: voice.id,
            text: `${voice.name} (${voice.lang})${tier}`,
          });
        }
      }
      dropdownEl.value = resolved?.id ?? '';
    };

    setting
      .addDropdown(drop => {
        dropdownEl = drop.selectEl;
        populateDropdown(this.host.engine.getVoices());
        drop.onChange(async value => {
          this.host.applyVoiceChange(value);
          await this.host.saveSettings();
        });
      })
      .addButton(btn => {
        btn.setButtonText('Refresh voices').onClick(() => {
          const updated = this.host.refreshVoices();
          populateDropdown(updated);
          new Notice(`Found ${updated.length} on-device voices.`);
        });
      });
  }

  private configureSpeedSetting(setting: Setting): void {
    setting.addDropdown(drop => {
      for (const rate of SPEED_OPTIONS) {
        drop.addOption(String(rate), formatSpeed(rate));
      }
      drop.setValue(String(this.host.settings.speed));
      drop.onChange(async value => {
        const parsed = Number.parseFloat(value);
        if (Number.isFinite(parsed)) {
          this.host.settings.speed = parsed;
          this.host.applyRateChange(parsed);
          await this.host.saveSettings();
        }
      });
    });
  }

  private configureHighlightSetting(setting: Setting): void {
    setting.addDropdown(drop => {
      drop
        .addOption('sentence-word', 'Sentence and word')
        .addOption('sentence', 'Sentence only')
        .addOption('off', 'Off')
        .setValue(this.host.settings.highlightStyle)
        .onChange(async value => {
          this.host.settings.highlightStyle = value as HighlightStyle;
          await this.host.saveSettings();
        });
    });
  }

  private configureToggleSetting(
    setting: Setting,
    key: 'followText' | 'skipCode' | 'skipFrontmatter' | 'skipTables' | 'readHeadings',
  ): void {
    setting.addToggle(toggle => {
      toggle.setValue(this.host.settings[key]).onChange(async value => {
        this.host.settings[key] = value;
        await this.host.saveSettings();
      });
    });
  }
}
