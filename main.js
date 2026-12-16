"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => CiceroPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian2 = require("obsidian");

// src/diagnostics-modal.ts
var import_obsidian = require("obsidian");
var SHORT_TEXT = "Cicero reads your notes on this device. Pause, resume, and boundary events should appear in the log below.";
var LONG_TEXT = [
  "This is a long single-utterance test for Cicero.",
  "In some desktop browsers and Electron shells, a single Web Speech utterance stops unexpectedly after about fifteen seconds unless text is split into shorter sentences.",
  "We are reading several continuous sentences in one utterance to measure whether playback reaches the end event cleanly or cuts off mid-sentence.",
  "Listen for whether the voice continues steadily through the middle of this paragraph and finishes the final sentence without stalling.",
  "Notice also whether word or sentence boundary events continue arriving throughout the entire utterance, or whether they stop early.",
  "If playback stops before this final sentence, record the elapsed seconds shown in the event log so we can design our sentence queue accordingly.",
  "This is the final sentence of the long utterance test. End of passage."
].join(" ");
var DiagnosticsModal = class extends import_obsidian.Modal {
  logs = [];
  voices = [];
  initialVoiceCount = 0;
  voicesChangedCount = 0;
  selectedVoiceUri = "";
  activeUtterance = null;
  utteranceStartedAt = null;
  boundaryWordCount = 0;
  boundarySentenceCount = 0;
  boundaryOtherCount = 0;
  envProbe = this.collectSyncEnv();
  summaryEl = null;
  voiceSelectEl = null;
  voiceSummaryEl = null;
  logEl = null;
  onVoicesChanged = () => {
    this.voicesChangedCount += 1;
    const count = this.refreshVoices(false);
    this.log(`voiceschanged #${this.voicesChangedCount}: ${count} voices`);
  };
  onVisibilityChange = () => {
    const synth = this.getSynth();
    const state = synth ? `speaking=${synth.speaking} paused=${synth.paused} pending=${synth.pending}` : "no speechSynthesis";
    this.log(`visibilitychange: ${document.visibilityState} (${state})`);
  };
  constructor(app) {
    super(app);
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("cicero-diag");
    contentEl.createEl("h2", { text: "Cicero diagnostics (phase 0)" });
    contentEl.createEl("p", {
      cls: "cicero-diag-note",
      text: "Runs on-device web speech and WebView checks. Nothing is sent over the network."
    });
    this.summaryEl = contentEl.createDiv({ cls: "cicero-diag-section" });
    this.renderEnvSummary();
    void this.probeWebGpuAdapter();
    const voiceSection = contentEl.createDiv({ cls: "cicero-diag-section" });
    voiceSection.createEl("h3", { text: "System voices" });
    this.voiceSummaryEl = voiceSection.createEl("p", { cls: "cicero-diag-meta" });
    const voiceRow = voiceSection.createDiv({ cls: "cicero-diag-row" });
    this.voiceSelectEl = voiceRow.createEl("select", { cls: "cicero-diag-select" });
    this.voiceSelectEl.addEventListener("change", () => {
      this.selectedVoiceUri = this.voiceSelectEl?.value ?? "";
      this.log(`Selected voice: ${this.selectedVoiceUri || "(default)"}`);
    });
    const refreshBtn = voiceRow.createEl("button", { text: "Refresh voices" });
    refreshBtn.addEventListener("click", () => {
      const count = this.refreshVoices(true);
      this.log(`Manual refresh: ${count} voices`);
    });
    const controlsSection = contentEl.createDiv({ cls: "cicero-diag-section" });
    controlsSection.createEl("h3", { text: "Playback tests" });
    const btnRow = controlsSection.createDiv({ cls: "cicero-diag-buttons" });
    this.addButton(btnRow, "Speak short", () => this.speakText(SHORT_TEXT, "short"));
    this.addButton(btnRow, "Speak long (~65s)", () => this.speakText(LONG_TEXT, "long"));
    this.addButton(btnRow, "Pause", () => this.pauseSpeech());
    this.addButton(btnRow, "Resume", () => this.resumeSpeech());
    this.addButton(btnRow, "Cancel", () => this.cancelSpeech());
    const logSection = contentEl.createDiv({ cls: "cicero-diag-section" });
    const logHeader = logSection.createDiv({ cls: "cicero-diag-row" });
    logHeader.createEl("h3", { text: "Event log" });
    const copyBtn = logHeader.createEl("button", { cls: "mod-cta", text: "Copy report" });
    copyBtn.addEventListener("click", () => {
      void this.copyReport();
    });
    const clearBtn = logHeader.createEl("button", { text: "Clear log" });
    clearBtn.addEventListener("click", () => {
      this.logs.length = 0;
      this.renderLog();
    });
    this.logEl = logSection.createEl("textarea", { cls: "cicero-diag-log" });
    this.logEl.readOnly = true;
    this.logEl.rows = 12;
    const synth = this.getSynth();
    if (synth) {
      this.initialVoiceCount = synth.getVoices().length;
      this.log(`Initial getVoices() count: ${this.initialVoiceCount}`);
      this.refreshVoices(false);
      synth.addEventListener("voiceschanged", this.onVoicesChanged);
    } else {
      this.log("window.speechSynthesis is not available.");
      this.renderVoiceList();
    }
    document.addEventListener("visibilitychange", this.onVisibilityChange);
  }
  onClose() {
    const synth = this.getSynth();
    if (synth) {
      synth.removeEventListener("voiceschanged", this.onVoicesChanged);
      synth.cancel();
    }
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.activeUtterance = null;
    this.contentEl.empty();
  }
  getSynth() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return null;
    }
    return window.speechSynthesis;
  }
  collectSyncEnv() {
    const platformTags = [];
    if (import_obsidian.Platform.isDesktopApp) platformTags.push("desktop");
    if (import_obsidian.Platform.isMobileApp) platformTags.push("mobile");
    if (import_obsidian.Platform.isMacOS) platformTags.push("macOS");
    if (import_obsidian.Platform.isIosApp) platformTags.push("iOS");
    if (import_obsidian.Platform.isAndroidApp) platformTags.push("Android");
    const nav = navigator;
    const win = window;
    return {
      platform: platformTags.join(", ") || "unknown",
      hardwareConcurrency: typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : null,
      speechSynthesis: typeof window !== "undefined" && "speechSynthesis" in window,
      speechSynthesisUtterance: typeof SpeechSynthesisUtterance !== "undefined",
      intlSegmenter: typeof Intl !== "undefined" && "Segmenter" in Intl,
      webAssembly: typeof WebAssembly !== "undefined",
      sharedArrayBuffer: typeof SharedArrayBuffer !== "undefined",
      crossOriginIsolated: win.crossOriginIsolated === true,
      webGpuPresent: Boolean(nav.gpu),
      webGpuAdapter: nav.gpu ? "checking\u2026" : "unavailable",
      audioContext: typeof AudioContext !== "undefined" || typeof win.webkitAudioContext !== "undefined"
    };
  }
  async probeWebGpuAdapter() {
    const nav = navigator;
    if (!nav.gpu?.requestAdapter) {
      this.envProbe.webGpuAdapter = "unavailable";
      this.renderEnvSummary();
      return;
    }
    try {
      const adapter = await nav.gpu.requestAdapter();
      this.envProbe.webGpuAdapter = adapter ? "available" : "null adapter";
    } catch (err) {
      this.envProbe.webGpuAdapter = `error: ${err instanceof Error ? err.message : String(err)}`;
    }
    this.renderEnvSummary();
  }
  renderEnvSummary() {
    if (!this.summaryEl) return;
    this.summaryEl.empty();
    this.summaryEl.createEl("h3", { text: "Environment" });
    const list = this.summaryEl.createEl("ul", { cls: "cicero-diag-list" });
    const items = [
      ["Platform", this.envProbe.platform],
      ["Web Speech API", `${this.envProbe.speechSynthesis ? "yes" : "no"} (utterance: ${this.envProbe.speechSynthesisUtterance ? "yes" : "no"})`],
      ["Intl.Segmenter", this.envProbe.intlSegmenter ? "yes" : "no"],
      ["WASM / AudioContext", `${this.envProbe.webAssembly ? "yes" : "no"} / ${this.envProbe.audioContext ? "yes" : "no"}`],
      ["SharedArrayBuffer / COI", `${this.envProbe.sharedArrayBuffer ? "yes" : "no"} / ${this.envProbe.crossOriginIsolated ? "yes" : "no"}`],
      ["WebGPU", `${this.envProbe.webGpuPresent ? "present" : "absent"} (${this.envProbe.webGpuAdapter})`]
    ];
    for (const [label, value] of items) {
      const li = list.createEl("li");
      li.createEl("strong", { text: `${label}: ` });
      li.appendText(value);
    }
  }
  refreshVoices(preserveSelection) {
    const synth = this.getSynth();
    if (!synth) return 0;
    this.voices = synth.getVoices();
    if (!preserveSelection || !this.selectedVoiceUri) {
      const preferred = this.voices.find((v) => /enhanced|premium/i.test(v.name) && v.lang.toLowerCase().startsWith("en")) ?? this.voices.find((v) => v.default) ?? this.voices.find((v) => v.lang.toLowerCase().startsWith("en")) ?? this.voices[0];
      this.selectedVoiceUri = preferred?.voiceURI ?? "";
    }
    this.renderVoiceList();
    return this.voices.length;
  }
  renderVoiceList() {
    if (this.voiceSummaryEl) {
      const localCount = this.voices.filter((v) => v.localService).length;
      const enhanced = this.voices.filter((v) => /enhanced|premium/i.test(`${v.name} ${v.voiceURI}`));
      const enhancedNames = enhanced.map((v) => `${v.name} (${v.lang})`).join(", ");
      this.voiceSummaryEl.setText(
        `Total: ${this.voices.length} (local: ${localCount}, voiceschanged: ${this.voicesChangedCount}). Enhanced/Premium detected: ${enhanced.length}${enhanced.length ? ` \u2014 ${enhancedNames}` : ""}.`
      );
    }
    if (!this.voiceSelectEl) return;
    this.voiceSelectEl.empty();
    const defaultOpt = this.voiceSelectEl.createEl("option", { value: "", text: "System default" });
    defaultOpt.selected = !this.selectedVoiceUri;
    for (const voice of this.voices) {
      const tag = voice.localService ? "local" : "remote";
      const opt = this.voiceSelectEl.createEl("option", {
        value: voice.voiceURI,
        text: `${voice.name} (${voice.lang}, ${tag})`
      });
      if (voice.voiceURI === this.selectedVoiceUri) {
        opt.selected = true;
      }
    }
  }
  speakText(text, label) {
    const synth = this.getSynth();
    if (!synth) {
      this.log("Cannot speak: speechSynthesis unavailable.");
      return;
    }
    synth.cancel();
    this.boundaryWordCount = 0;
    this.boundarySentenceCount = 0;
    this.boundaryOtherCount = 0;
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = this.voices.find((v) => v.voiceURI === this.selectedVoiceUri);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    this.activeUtterance = utterance;
    this.utteranceStartedAt = Date.now();
    this.log(`speak(${label}) voice=${voice ? `${voice.name} [${voice.lang}]` : "default"} chars=${text.length}`);
    utterance.onstart = () => {
      this.log(`event: start (${label}, +${this.elapsedMs()}ms)`);
    };
    utterance.onboundary = (event) => {
      const kind = event.name || "unknown";
      if (kind === "word") this.boundaryWordCount += 1;
      else if (kind === "sentence") this.boundarySentenceCount += 1;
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
        `event: end (${label}, +${this.elapsedMs()}ms, boundaries: word=${this.boundaryWordCount}, sentence=${this.boundarySentenceCount}, other=${this.boundaryOtherCount})`
      );
      if (this.activeUtterance === utterance) {
        this.activeUtterance = null;
      }
    };
    utterance.onerror = (event) => {
      this.log(`event: error (${label}, +${this.elapsedMs()}ms) error=${event.error}`);
      if (this.activeUtterance === utterance) {
        this.activeUtterance = null;
      }
    };
    synth.speak(utterance);
  }
  pauseSpeech() {
    const synth = this.getSynth();
    if (!synth) return;
    this.log(`action: pause (before: speaking=${synth.speaking}, paused=${synth.paused})`);
    synth.pause();
    this.log(`action: pause (after: speaking=${synth.speaking}, paused=${synth.paused})`);
  }
  resumeSpeech() {
    const synth = this.getSynth();
    if (!synth) return;
    this.log(`action: resume (before: speaking=${synth.speaking}, paused=${synth.paused})`);
    synth.resume();
    this.log(`action: resume (after: speaking=${synth.speaking}, paused=${synth.paused})`);
  }
  cancelSpeech() {
    const synth = this.getSynth();
    if (!synth) return;
    this.log(`action: cancel (before: speaking=${synth.speaking}, paused=${synth.paused})`);
    synth.cancel();
    this.activeUtterance = null;
    this.log(`action: cancel (after: speaking=${synth.speaking}, paused=${synth.paused})`);
  }
  elapsedMs() {
    return this.utteranceStartedAt ? Date.now() - this.utteranceStartedAt : 0;
  }
  log(message) {
    const time = (/* @__PURE__ */ new Date()).toISOString().slice(11, 23);
    this.logs.push(`[${time}] ${message}`);
    this.renderLog();
  }
  renderLog() {
    if (!this.logEl) return;
    this.logEl.value = this.logs.join("\n");
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }
  addButton(container, text, onClick) {
    const btn = container.createEl("button", { text });
    btn.addEventListener("click", onClick);
  }
  buildReport() {
    const voiceRecords = this.voices.map((v) => ({
      name: v.name,
      lang: v.lang,
      voiceURI: v.voiceURI,
      localService: v.localService,
      default: v.default
    }));
    const enhanced = voiceRecords.filter((v) => /enhanced|premium/i.test(`${v.name} ${v.voiceURI}`));
    return [
      "# Cicero Phase 0 diagnostic report",
      "",
      `Generated: ${(/* @__PURE__ */ new Date()).toISOString()}`,
      "",
      "## Environment",
      "```json",
      JSON.stringify(this.envProbe, null, 2),
      "```",
      "",
      "## Voices summary",
      `- Initial getVoices() count: ${this.initialVoiceCount}`,
      `- voiceschanged events: ${this.voicesChangedCount}`,
      `- Current total: ${voiceRecords.length}`,
      `- Local voices (localService=true): ${voiceRecords.filter((v) => v.localService).length}`,
      `- Enhanced/Premium matches: ${enhanced.length}`,
      "",
      "## Voices list",
      "```json",
      JSON.stringify(voiceRecords, null, 2),
      "```",
      "",
      "## Event log",
      "```",
      this.logs.join("\n"),
      "```",
      ""
    ].join("\n");
  }
  async copyReport() {
    const report = this.buildReport();
    try {
      await navigator.clipboard.writeText(report);
      new import_obsidian.Notice("Cicero diagnostic report copied to clipboard.");
    } catch {
      if (this.logEl) {
        this.logEl.value = report;
        this.logEl.select();
      }
      new import_obsidian.Notice("Clipboard unavailable; full report placed in log box.");
    }
  }
};

// src/main.ts
var CiceroPlugin = class extends import_obsidian2.Plugin {
  onload() {
    this.addRibbonIcon("volume-2", "Open Cicero diagnostics", () => {
      new DiagnosticsModal(this.app).open();
    });
    this.addCommand({
      id: "open-diagnostics",
      name: "Open diagnostics",
      callback: () => {
        new DiagnosticsModal(this.app).open();
      }
    });
  }
  onunload() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }
};
