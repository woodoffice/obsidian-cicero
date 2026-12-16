import {
  App,
  Notice,
  Platform,
  Plugin,
  PluginSettingTab,
  Setting,
  SettingDefinitionItem,
  setIcon,
} from 'obsidian';
import { SpeechEngine, VoiceInfo, VoicePreference, resolveVoice } from './engine/types';
import {
  CiceroSettings,
  DEFAULT_SETTINGS,
  HighlightStyle,
  buildLanguageOptions,
  formatVoiceDisplayName,
  appLocale,
  baseLanguage,
  getPreviewSampleForLanguage,
  migrateSettings,
} from './settings-helpers';
import { ExtractionOptions } from './text/markdown-extractor';
import { SPEED_OPTIONS, formatSpeed } from './ui/player-bar';

export { DEFAULT_SETTINGS, migrateSettings };
export type { CiceroSettings, HighlightStyle };

export function toVoicePreference(settings: CiceroSettings): VoicePreference {
  return {
    voiceId: settings.voiceId,
    voiceName: settings.voiceName,
    voiceLang: settings.voiceLang,
  };
}

export function toExtractionOptions(settings: CiceroSettings, baseOffset = 0): ExtractionOptions {
  return {
    skipFrontmatter: !settings.readProperties,
    skipCode: !settings.readCode,
    skipTables: !settings.readTables,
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
  setLocalVoicesEnabled(enabled: boolean): Promise<VoiceInfo[]>;
  isPreviewPlaying(): boolean;
  togglePreview(sampleText: string, onStateChange: (playing: boolean) => void): void;
  stopPreview(): void;
}

export class CiceroSettingTab extends PluginSettingTab {
  private readonly host: CiceroSettingsHost;
  private selectedLanguage = '';
  private sampleText = '';
  private sampleEditedByUser = false;

  private languageSelectEl: HTMLSelectElement | null = null;
  private voiceSelectEl: HTMLSelectElement | null = null;
  private previewInputEl: HTMLTextAreaElement | null = null;
  private previewBtnEl: HTMLButtonElement | null = null;
  private unsubscribeVoices: (() => void) | null = null;

  constructor(app: App, plugin: CiceroSettingsHost & Plugin) {
    super(app, plugin);
    this.host = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: 'Cicero overview',
        searchable: false,
        render: setting => this.renderIntro(setting),
      },
      {
        type: 'group',
        name: 'Voice',
        items: [
          {
            name: 'Language',
            render: setting => this.configureLanguageSetting(setting),
          },
          {
            name: 'Voice',
            render: setting => this.configureVoiceSetting(setting),
          },
          {
            name: 'Voice preview',
            searchable: false,
            render: setting => this.renderPreviewSetting(setting),
          },
          {
            name: 'Local voices',
            render: setting => this.configureLocalVoicesSetting(setting),
          },
          {
            name: 'Better voices',
            desc: 'Download Enhanced and Premium voices.',
            render: setting => this.renderBetterVoices(setting),
          },
        ],
      },
      {
        type: 'group',
        name: 'Reading',
        items: [
          {
            name: 'Reading speed',
            render: setting => this.configureSpeedSetting(setting),
          },
          {
            name: 'Highlight',
            render: setting => this.configureHighlightSetting(setting),
          },
          {
            name: 'Follow text',
            desc: 'Scroll with the spoken passage.',
            render: setting => this.configureToggleSetting(setting, 'followText'),
          },
        ],
      },
      {
        type: 'group',
        name: 'Content',
        items: [
          {
            name: 'Content summary',
            searchable: false,
            render: setting => this.renderContentIntro(setting),
          },
          {
            name: 'Headings',
            render: setting => this.configureToggleSetting(setting, 'readHeadings'),
          },
          {
            name: 'Properties',
            render: setting => this.configureToggleSetting(setting, 'readProperties'),
          },
          {
            name: 'Code',
            render: setting => this.configureToggleSetting(setting, 'readCode'),
          },
          {
            name: 'Tables',
            render: setting => this.configureToggleSetting(setting, 'readTables'),
          },
        ],
      },
      {
        name: 'Privacy',
        searchable: false,
        render: setting => this.renderPrivacyFooter(setting),
      },
    ];
  }

  display(): void {
    this.renderLegacy();
  }

  hide(): void {
    this.host.stopPreview();
    this.unsubscribeVoices?.();
    this.unsubscribeVoices = null;
    this.languageSelectEl = null;
    this.voiceSelectEl = null;
    this.previewInputEl = null;
    this.previewBtnEl = null;
  }

  private renderLegacy(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass('cicero-settings');

    this.renderIntro(new Setting(containerEl));

    new Setting(containerEl).setName('Voice').setHeading();
    this.configureLanguageSetting(new Setting(containerEl).setName('Language'));
    this.configureVoiceSetting(new Setting(containerEl).setName('Voice'));
    this.renderPreviewSetting(new Setting(containerEl));
    this.configureLocalVoicesSetting(new Setting(containerEl).setName('Local voices'));
    this.renderBetterVoices(new Setting(containerEl));

    new Setting(containerEl).setName('Reading').setHeading();
    this.configureSpeedSetting(new Setting(containerEl).setName('Reading speed'));
    this.configureHighlightSetting(new Setting(containerEl).setName('Highlight'));
    this.configureToggleSetting(
      new Setting(containerEl).setName('Follow text').setDesc('Scroll with the spoken passage.'),
      'followText',
    );

    new Setting(containerEl).setName('Content').setHeading();
    this.renderContentIntro(new Setting(containerEl));
    this.configureToggleSetting(new Setting(containerEl).setName('Headings'), 'readHeadings');
    this.configureToggleSetting(new Setting(containerEl).setName('Properties'), 'readProperties');
    this.configureToggleSetting(new Setting(containerEl).setName('Code'), 'readCode');
    this.configureToggleSetting(new Setting(containerEl).setName('Tables'), 'readTables');

    this.renderPrivacyFooter(new Setting(containerEl));
  }

  private ensureInitialVoiceState(): VoiceInfo[] {
    if (!this.unsubscribeVoices) {
      // Voices load asynchronously and change when the user downloads one.
      this.unsubscribeVoices = this.host.engine.onVoicesChanged(updated => this.repopulate(updated));
    }
    const voices = this.host.engine.getVoices();
    const resolved = resolveVoice(voices, toVoicePreference(this.host.settings), appLocale());
    if (!this.selectedLanguage) {
      this.selectedLanguage = baseLanguage(resolved?.lang || voices[0]?.lang || 'en');
    }
    if (!this.sampleText) {
      this.sampleText = getPreviewSampleForLanguage(this.selectedLanguage);
    }
    return voices;
  }

  private renderIntro(setting: Setting): void {
    setting.settingEl.addClass('cicero-setting-block', 'cicero-setting-intro');
    setting.infoEl.empty();
    setting.controlEl.remove();
    setting.infoEl.createEl('p', {
      cls: 'cicero-intro-subtitle',
      text: 'Listen to your notes. Privately, on your device.',
    });
  }

  private configureLanguageSetting(setting: Setting): void {
    const voices = this.ensureInitialVoiceState();
    setting.addDropdown(drop => {
      this.languageSelectEl = drop.selectEl;
      this.populateLanguages(voices);
      drop.onChange(async value => {
        this.selectedLanguage = value;
        const allVoices = this.host.engine.getVoices();
        const matching = allVoices.filter(v => baseLanguage(v.lang) === value);
        this.populateVoicesForLanguage(matching);

        const nextVoice = matching[0];
        if (nextVoice) {
          this.host.applyVoiceChange(nextVoice.id);
          await this.host.saveSettings();
        }

        if (!this.sampleEditedByUser) {
          this.sampleText = getPreviewSampleForLanguage(value);
          if (this.previewInputEl) {
            this.previewInputEl.value = this.sampleText;
          }
        }
      });
    });
  }

  private configureVoiceSetting(setting: Setting): void {
    const voices = this.ensureInitialVoiceState();
    setting.addDropdown(drop => {
      this.voiceSelectEl = drop.selectEl;
      const filtered = this.getVoicesForSelectedLanguage(voices);
      this.populateVoicesForLanguage(filtered);
      drop.onChange(async value => {
        this.host.applyVoiceChange(value);
        await this.host.saveSettings();
      });
    });
  }

  private renderPreviewSetting(setting: Setting): void {
    this.ensureInitialVoiceState();
    setting.settingEl.addClass('cicero-setting-block', 'cicero-preview-row');
    setting.infoEl.empty();
    setting.controlEl.remove();

    const box = setting.infoEl.createDiv({ cls: 'cicero-preview-box' });
    const header = box.createDiv({ cls: 'cicero-preview-header' });
    header.createSpan({ cls: 'cicero-preview-label', text: 'Voice preview' });

    const btn = header.createEl('button', {
      cls: 'cicero-preview-btn clickable-icon',
      attr: { type: 'button', 'aria-label': 'Play voice preview', title: 'Play voice preview' },
    });
    this.previewBtnEl = btn;
    this.updatePreviewButton(this.host.isPreviewPlaying());
    btn.addEventListener('click', () => {
      const text = (this.previewInputEl?.value ?? this.sampleText).trim() ||
        getPreviewSampleForLanguage(this.selectedLanguage);
      this.host.togglePreview(text, playing => {
        this.updatePreviewButton(playing);
      });
    });

    const input = box.createEl('textarea', {
      cls: 'cicero-preview-input',
      attr: {
        rows: '2',
        'aria-label': 'Voice preview text',
      },
    });
    input.value = this.sampleText;
    input.addEventListener('input', () => {
      this.sampleText = input.value;
      this.sampleEditedByUser = true;
    });
    this.previewInputEl = input;
  }

  private renderBetterVoices(setting: Setting): void {
    setting.settingEl.addClass('cicero-better-voices-row');
    setting.setName('Better voices');
    setting.setDesc(
      createFragment(frag => {
        frag.appendText('Apple offers free Enhanced and Premium voices. Download them in your device settings.');
        frag.createDiv({ cls: 'cicero-better-voices-steps', text: downloadInstructions() });
      }),
    );

    if (Platform.isMacOS) {
      // Obsidian does not open system settings links from plugins, so link Apple's guide instead.
      setting.addButton(button =>
        button.setButtonText('Download voices ↗').onClick(() => {
          window.open('https://support.apple.com/guide/mac-help/mchlp2290/mac');
        }),
      );
    }

    setting.addButton(button =>
      button.setButtonText('Refresh voices').onClick(() => {
        const updated = this.host.refreshVoices();
        this.repopulate(updated);
        const better = updated.filter(v => v.quality !== 'unknown').length;
        const local = updated.filter(v => v.source === 'local-server').length;
        new Notice(
          `Found ${updated.length - local} system voices, ${better} Enhanced or Premium${local ? `, and ${local} local voices` : ''}.`,
        );
      }),
    );
  }

  private configureLocalVoicesSetting(setting: Setting): void {
    if (!Platform.isDesktopApp) {
      setting.settingEl.hide();
      return;
    }
    setting.setDesc('Add voices from a voice service running on this computer. Your notes stay on this device.');
    setting.addToggle(toggle => {
      toggle.setValue(this.host.settings.localVoices).onChange(async value => {
        const local = await this.host.setLocalVoicesEnabled(value);
        this.repopulate(this.host.engine.getVoices());
        if (value) {
          new Notice(
            local.length > 0
              ? `Found ${local.length} local voices.`
              : 'The local voice service is not running on this computer.',
          );
        }
      });
    });
  }

  private repopulate(voices: VoiceInfo[]): void {
    this.populateLanguages(voices);
    this.populateVoicesForLanguage(this.getVoicesForSelectedLanguage(voices));
  }

  private configureSpeedSetting(setting: Setting): void {
    setting.addDropdown(drop => {
      drop.selectEl.addClass('cicero-mono-select');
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
    const supportsWord = this.host.engine.capabilities.supportsWordBoundary;
    setting.addDropdown(drop => {
      if (supportsWord) {
        drop.addOption('sentence-word', 'Sentence and word');
      }
      drop.addOption('sentence', 'Sentence');
      drop.addOption('off', 'Off');

      const current =
        !supportsWord && this.host.settings.highlightStyle === 'sentence-word'
          ? 'sentence'
          : this.host.settings.highlightStyle;
      drop.setValue(current);
      drop.onChange(async value => {
        this.host.settings.highlightStyle = value as HighlightStyle;
        await this.host.saveSettings();
      });
    });
  }

  private renderContentIntro(setting: Setting): void {
    setting.settingEl.addClass('cicero-setting-block', 'cicero-section-desc-row');
    setting.infoEl.empty();
    setting.controlEl.remove();
    setting.infoEl.createEl('p', {
      cls: 'cicero-section-desc',
      text: 'Choose what Cicero reads aloud.',
    });
  }

  private configureToggleSetting(
    setting: Setting,
    key: 'followText' | 'readHeadings' | 'readProperties' | 'readCode' | 'readTables',
  ): void {
    setting.addToggle(toggle => {
      toggle.setValue(this.host.settings[key]).onChange(async value => {
        this.host.settings[key] = value;
        await this.host.saveSettings();
      });
    });
  }

  private renderPrivacyFooter(setting: Setting): void {
    setting.settingEl.addClass('cicero-setting-block', 'cicero-privacy-row');
    setting.infoEl.empty();
    setting.controlEl.remove();

    const footer = setting.infoEl.createDiv({ cls: 'cicero-privacy-footer' });
    const iconSpan = footer.createSpan({ cls: 'cicero-privacy-icon' });
    setIcon(iconSpan, 'shield-check');
    footer.createSpan({ text: 'Your notes never leave your device.' });
  }

  private populateLanguages(voices: VoiceInfo[]): void {
    if (!this.languageSelectEl) return;
    this.languageSelectEl.empty();

    const languages = buildLanguageOptions(voices);
    if (languages.length === 0) {
      this.languageSelectEl.createEl('option', { value: '', text: 'System default' });
      return;
    }

    if (!languages.some(l => l.code === this.selectedLanguage)) {
      const resolved = resolveVoice(voices, toVoicePreference(this.host.settings), appLocale());
      this.selectedLanguage = resolved ? baseLanguage(resolved.lang) : languages[0].code;
    }

    for (const lang of languages) {
      this.languageSelectEl.createEl('option', { value: lang.code, text: lang.label });
    }
    this.languageSelectEl.value = this.selectedLanguage;
  }

  private getVoicesForSelectedLanguage(voices: VoiceInfo[]): VoiceInfo[] {
    if (!this.selectedLanguage) return voices;
    return voices.filter(v => baseLanguage(v.lang) === this.selectedLanguage);
  }

  private populateVoicesForLanguage(voices: VoiceInfo[]): void {
    if (!this.voiceSelectEl) return;
    this.voiceSelectEl.empty();

    if (voices.length === 0) {
      this.voiceSelectEl.createEl('option', { value: '', text: 'No on-device voices' });
      return;
    }

    // Premium and Enhanced first. Quality is unknown for every other voice.
    const isLocal = (v: VoiceInfo): boolean => v.source === 'local-server';
    const groups: [string, VoiceInfo[]][] = [
      ['Local voices', voices.filter(isLocal)],
      ['Premium', voices.filter(v => !isLocal(v) && v.quality === 'premium')],
      ['Enhanced', voices.filter(v => !isLocal(v) && v.quality === 'enhanced')],
      ['Other voices', voices.filter(v => !isLocal(v) && v.quality === 'unknown')],
    ];
    const showDialect = new Set(voices.map(v => v.lang)).size > 1;
    const useGroups = groups.filter(([, list]) => list.length > 0).length > 1;
    for (const [label, list] of groups) {
      if (list.length === 0) continue;
      const parent = useGroups ? this.voiceSelectEl.createEl('optgroup', { attr: { label } }) : this.voiceSelectEl;
      for (const voice of list) {
        parent.createEl('option', { value: voice.id, text: formatVoiceDisplayName(voice, showDialect) });
      }
    }

    const resolved = resolveVoice(voices, toVoicePreference(this.host.settings), appLocale());
    this.voiceSelectEl.value = resolved?.id ?? voices[0].id;
  }

  private updatePreviewButton(playing: boolean): void {
    if (!this.previewBtnEl) return;
    this.previewBtnEl.empty();
    setIcon(this.previewBtnEl, playing ? 'circle-stop' : 'circle-play');
    const label = playing ? 'Stop voice preview' : 'Play voice preview';
    this.previewBtnEl.setAttribute('aria-label', label);
    this.previewBtnEl.setAttribute('title', label);
  }
}

function downloadInstructions(): string {
  if (Platform.isIosApp) {
    return 'Settings → Accessibility → Read & Speak → Voices (Spoken Content on iOS 18 and earlier). Not every voice is available to Cicero; restart Obsidian if a new voice does not appear.';
  }
  if (Platform.isMacOS) {
    return 'System Settings → Accessibility → Read & Speak (Spoken Content on macOS 15 and earlier) → System voice → Manage Voices. Not every voice is available to Cicero; restart Obsidian if a new voice does not appear.';
  }
  return 'Install voices in your system speech settings, then refresh voices here.';
}
