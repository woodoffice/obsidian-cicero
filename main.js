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
var import_obsidian4 = require("obsidian");

// src/editor/highlight-extension.ts
var import_state = require("@codemirror/state");
var import_view = require("@codemirror/view");
var setCiceroHighlight = import_state.StateEffect.define();
var sentenceMark = import_view.Decoration.mark({ class: "cicero-highlight-sentence" });
var wordMark = import_view.Decoration.mark({ class: "cicero-highlight-word" });
function buildDecorations(docLength, highlight) {
  if (!highlight) return import_view.Decoration.none;
  const marks = [];
  if (highlight.sentence) {
    const from = Math.max(0, Math.min(highlight.sentence.from, docLength));
    const to = Math.max(from, Math.min(highlight.sentence.to, docLength));
    if (to > from) {
      marks.push({ from, to, deco: sentenceMark });
    }
  }
  if (highlight.word) {
    const from = Math.max(0, Math.min(highlight.word.from, docLength));
    const to = Math.max(from, Math.min(highlight.word.to, docLength));
    if (to > from) {
      marks.push({ from, to, deco: wordMark });
    }
  }
  if (marks.length === 0) return import_view.Decoration.none;
  marks.sort((a, b) => a.from !== b.from ? a.from - b.from : a.to - b.to);
  const builder = new import_state.RangeSetBuilder();
  for (const item of marks) {
    builder.add(item.from, item.to, item.deco);
  }
  return builder.finish();
}
var ciceroHighlightField = import_state.StateField.define({
  create() {
    return import_view.Decoration.none;
  },
  update(decorations, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setCiceroHighlight)) {
        return buildDecorations(tr.state.doc.length, effect.value);
      }
    }
    if (tr.docChanged) {
      return decorations.map(tr.changes);
    }
    return decorations;
  },
  provide: (field) => import_view.EditorView.decorations.from(field)
});
var EditorHighlightBridge = class {
  views = /* @__PURE__ */ new Set();
  targetContainer = null;
  onManualScroll;
  constructor(onManualScroll) {
    this.onManualScroll = onManualScroll;
  }
  registerView(view) {
    this.views.add(view);
  }
  unregisterView(view) {
    this.views.delete(view);
  }
  handleScrollEvent(view) {
    if (this.isTargetView(view)) {
      this.onManualScroll();
    }
  }
  setTargetContainer(containerEl) {
    if (this.targetContainer !== containerEl) {
      this.clearAll();
      this.targetContainer = containerEl;
    }
  }
  applyHighlight(highlight, followRange) {
    for (const view of this.views) {
      if (this.isTargetView(view)) {
        dispatchHighlight(view, highlight, followRange);
      } else {
        dispatchHighlight(view, null, null);
      }
    }
  }
  clearAll() {
    for (const view of this.views) {
      dispatchHighlight(view, null, null);
    }
  }
  dispose() {
    this.clearAll();
    this.targetContainer = null;
    this.views.clear();
  }
  isTargetView(view) {
    return Boolean(this.targetContainer && this.targetContainer.contains(view.dom));
  }
};
function createCiceroHighlightExtension(bridge) {
  const tracker = import_view.ViewPlugin.fromClass(
    class {
      view;
      onScroll = () => {
        bridge.handleScrollEvent(this.view);
      };
      constructor(view) {
        this.view = view;
        bridge.registerView(view);
        view.scrollDOM.addEventListener("wheel", this.onScroll, { passive: true });
        view.scrollDOM.addEventListener("touchstart", this.onScroll, { passive: true });
      }
      destroy() {
        this.view.scrollDOM.removeEventListener("wheel", this.onScroll);
        this.view.scrollDOM.removeEventListener("touchstart", this.onScroll);
        bridge.unregisterView(this.view);
      }
    }
  );
  return [ciceroHighlightField, tracker];
}
function dispatchHighlight(view, highlight, followRange) {
  const effects = [setCiceroHighlight.of(highlight)];
  if (followRange) {
    const pos = Math.max(0, Math.min(followRange.from, view.state.doc.length));
    const prefersReducedMotion = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    effects.push(
      import_view.EditorView.scrollIntoView(pos, {
        y: prefersReducedMotion ? "nearest" : "center",
        yMargin: 72
      })
    );
  }
  view.dispatch({ effects });
}

// src/engine/local-server-engine.ts
var import_obsidian = require("obsidian");

// src/engine/local-voices.ts
var LOCAL_VOICE_PREFIX = "local:";
var LOCAL_SERVER_UNAVAILABLE_MESSAGE = "The local voice service is not running. Start it, or choose an Apple voice in Cicero settings.";
var VOICE_LANGS = {
  a: "en-US",
  b: "en-GB",
  e: "es-ES",
  f: "fr-FR",
  h: "hi-IN",
  i: "it-IT",
  j: "ja-JP",
  p: "pt-BR",
  z: "zh-CN"
};
function isLoopbackUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" && (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "[::1]");
  } catch {
    return false;
  }
}
function toLocalVoiceInfo(id) {
  const match = /^([a-z])[fm]_([a-z0-9]+)$/i.exec(id);
  if (!match) return null;
  const lang = VOICE_LANGS[match[1].toLowerCase()];
  if (!lang) return null;
  const name = match[2].charAt(0).toUpperCase() + match[2].slice(1);
  return {
    id: `${LOCAL_VOICE_PREFIX}${id}`,
    name,
    lang,
    localService: true,
    isDefault: false,
    quality: "unknown",
    source: "local-server"
  };
}

// src/engine/local-server-engine.ts
var LocalServerEngine = class {
  id = "local-server";
  capabilities = {
    supportsPause: true,
    supportsWordBoundary: false,
    isLocalOnly: true
  };
  baseUrl;
  voices = [];
  listeners = /* @__PURE__ */ new Set();
  cache = /* @__PURE__ */ new Map();
  playback = null;
  token = 0;
  constructor(baseUrl) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }
  setBaseUrl(baseUrl) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.cache.clear();
  }
  isAvailable() {
    return isLoopbackUrl(this.baseUrl);
  }
  getVoices() {
    return this.voices;
  }
  refreshVoices() {
    void this.loadVoices();
    return this.voices;
  }
  /** Fetches the voice list; listeners are told when it changes. */
  async loadVoices() {
    let next = [];
    if (this.isAvailable()) {
      try {
        const response = await (0, import_obsidian.requestUrl)({ url: `${this.baseUrl}/v1/audio/voices`, throw: false });
        const ids = (response.status === 200 ? response.json.voices : []) ?? [];
        if (Array.isArray(ids)) {
          next = ids.filter((id) => typeof id === "string").map(toLocalVoiceInfo).filter((v) => v !== null);
        }
      } catch {
        next = [];
      }
    }
    const changed = next.map((v) => v.id).join() !== this.voices.map((v) => v.id).join();
    this.voices = next;
    if (changed) {
      for (const listener of this.listeners) listener(next);
    }
    return next;
  }
  speak(request, callbacks) {
    this.stop();
    const token = this.token;
    const voice = this.voices.find((v) => v.id === request.voiceId);
    if (!voice || !this.isAvailable()) {
      callbacks.onError("no-local-voice", LOCAL_SERVER_UNAVAILABLE_MESSAGE);
      return;
    }
    this.fetchAudio(request.text, voice.id).then((buffer) => {
      if (token !== this.token) return;
      const url = URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
      const audio = new Audio(url);
      audio.preservesPitch = true;
      audio.playbackRate = clampRate(request.rate);
      this.playback = { audio, url };
      audio.onplay = () => {
        if (token === this.token) callbacks.onStart();
      };
      audio.onended = () => {
        if (token !== this.token) return;
        this.release();
        callbacks.onEnd();
      };
      audio.onerror = () => {
        if (token !== this.token) return;
        this.release();
        callbacks.onError("audio-error", "Could not play the local voice.");
      };
      void audio.play().catch(() => {
        if (token === this.token) callbacks.onError("audio-error", "Could not play the local voice.");
      });
    }).catch(() => {
      this.cache.delete(cacheKey(request.text, voice.id));
      if (token === this.token) callbacks.onError("local-server-unavailable", LOCAL_SERVER_UNAVAILABLE_MESSAGE);
    });
  }
  /** Starts generating the next sentence so it is ready when the current one ends. */
  prefetch(request) {
    if (this.voices.some((v) => v.id === request.voiceId)) {
      void this.fetchAudio(request.text, request.voiceId).catch(() => {
        this.cache.delete(cacheKey(request.text, request.voiceId));
      });
    }
  }
  pause() {
    this.playback?.audio.pause();
  }
  resume() {
    void this.playback?.audio.play();
  }
  stop() {
    this.token += 1;
    this.release();
  }
  onVoicesChanged(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  dispose() {
    this.stop();
    this.cache.clear();
    this.listeners.clear();
  }
  fetchAudio(text, voiceId) {
    const key = cacheKey(text, voiceId);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const pending = (0, import_obsidian.requestUrl)({
      url: `${this.baseUrl}/v1/audio/speech`,
      method: "POST",
      contentType: "application/json",
      body: JSON.stringify({ input: text, voice: voiceId.slice(LOCAL_VOICE_PREFIX.length), speed: 1 })
    }).then((response) => response.arrayBuffer);
    this.cache.set(key, pending);
    while (this.cache.size > 8) {
      const oldest = this.cache.keys().next().value;
      if (oldest === void 0) break;
      this.cache.delete(oldest);
    }
    return pending;
  }
  release() {
    if (!this.playback) return;
    const { audio, url } = this.playback;
    this.playback = null;
    audio.onplay = null;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    URL.revokeObjectURL(url);
  }
};
function cacheKey(text, voiceId) {
  return `${voiceId}\0${text}`;
}
function clampRate(rate) {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(0.5, Math.min(3, rate));
}

// src/engine/combined-engine.ts
var CombinedEngine = class {
  constructor(system, local) {
    this.system = system;
    this.local = local;
    this.active = system;
  }
  id = "combined";
  localEnabled = false;
  active;
  get capabilities() {
    return this.system.capabilities;
  }
  setLocalEnabled(enabled) {
    this.localEnabled = enabled;
    if (!enabled && this.active === this.local) this.local.stop();
    if (enabled) void this.local.loadVoices();
  }
  isAvailable() {
    return this.system.isAvailable() || this.localEnabled && this.local.isAvailable();
  }
  getVoices() {
    const local = this.localEnabled ? this.local.getVoices() : [];
    return [...local, ...this.system.getVoices()];
  }
  refreshVoices() {
    if (this.localEnabled) this.local.refreshVoices();
    this.system.refreshVoices();
    return this.getVoices();
  }
  speak(request, callbacks) {
    const next = this.engineFor(request.voiceId);
    if (next !== this.active) this.active.stop();
    this.active = next;
    next.speak(request, callbacks);
  }
  prefetch(request) {
    this.engineFor(request.voiceId).prefetch?.(request);
  }
  pause() {
    this.active.pause();
  }
  resume() {
    this.active.resume();
  }
  stop() {
    this.system.stop();
    this.local.stop();
  }
  onVoicesChanged(listener) {
    const notify = () => listener(this.getVoices());
    const offSystem = this.system.onVoicesChanged(notify);
    const offLocal = this.local.onVoicesChanged(notify);
    return () => {
      offSystem();
      offLocal();
    };
  }
  dispose() {
    this.system.dispose();
    this.local.dispose();
  }
  engineFor(voiceId) {
    return this.localEnabled && voiceId.startsWith(LOCAL_VOICE_PREFIX) ? this.local : this.system;
  }
};

// src/engine/types.ts
function classifyVoiceQuality(name) {
  if (/\(\s*premium\s*\)\s*$/i.test(name)) return "premium";
  if (/\(\s*enhanced\s*\)\s*$/i.test(name)) return "enhanced";
  return "unknown";
}
var QUALITY_RANK = {
  premium: 0,
  enhanced: 1,
  unknown: 2
};
function sortVoices(voices) {
  return [...voices].sort((a, b) => {
    if (a.localService !== b.localService) return a.localService ? -1 : 1;
    const qDiff = QUALITY_RANK[a.quality] - QUALITY_RANK[b.quality];
    if (qDiff !== 0) return qDiff;
    const langDiff = a.lang.localeCompare(b.lang);
    if (langDiff !== 0) return langDiff;
    return a.name.localeCompare(b.name);
  });
}
function sameLang(a, b) {
  return a.replace("_", "-").toLowerCase() === b.replace("_", "-").toLowerCase();
}
function baseLang(tag) {
  return tag.replace("_", "-").split("-")[0].toLowerCase();
}
function resolveVoice(voices, preference, fallbackLocale = "") {
  const local = sortVoices(voices.filter((v) => v.localService));
  if (local.length === 0) return null;
  const hasPreference = Boolean(preference.voiceId || preference.voiceName || preference.voiceLang);
  if (hasPreference) {
    if (preference.voiceId) {
      const byId = local.find((v) => v.id === preference.voiceId);
      if (byId) return byId;
    }
    if (!preference.voiceLang) return null;
    if (preference.voiceName) {
      const lowerName = preference.voiceName.toLowerCase();
      const byName = local.find(
        (v) => v.name.toLowerCase() === lowerName && sameLang(v.lang, preference.voiceLang)
      );
      if (byName) return byName;
    }
    return local.find((v) => sameLang(v.lang, preference.voiceLang)) ?? null;
  }
  const systemDefault = local.find((v) => v.isDefault) ?? null;
  const locale = fallbackLocale || systemDefault?.lang || "";
  if (locale) {
    const byDialect = local.find((v) => sameLang(v.lang, locale));
    if (byDialect) return byDialect;
    const byBase = local.find((v) => baseLang(v.lang) === baseLang(locale));
    if (byBase) return byBase;
  }
  return systemDefault;
}

// src/engine/web-speech-engine.ts
var NO_LOCAL_VOICE_MESSAGE = "No on-device voice for this language. Download one in your device settings, then refresh voices in Cicero settings.";
var WebSpeechEngine = class {
  id = "web-speech";
  capabilities = {
    supportsPause: true,
    supportsWordBoundary: true,
    isLocalOnly: true
  };
  listeners = /* @__PURE__ */ new Set();
  rawVoices = [];
  activeUtterance = null;
  handleVoicesChanged = () => {
    this.refreshVoices();
  };
  constructor() {
    const synth = this.getSynth();
    if (synth) {
      this.rawVoices = filterLocalVoices(synth.getVoices());
      synth.addEventListener("voiceschanged", this.handleVoicesChanged);
    }
  }
  isAvailable() {
    return this.getSynth() !== null && typeof SpeechSynthesisUtterance !== "undefined";
  }
  getVoices() {
    if (this.rawVoices.length === 0) {
      this.refreshVoices();
    }
    return sortVoices(this.rawVoices.map(toVoiceInfo));
  }
  /** Re-reads the system list and notifies listeners when it changed. */
  refreshVoices() {
    const synth = this.getSynth();
    const before = signature(this.rawVoices);
    this.rawVoices = synth ? filterLocalVoices(synth.getVoices()) : [];
    const updated = sortVoices(this.rawVoices.map(toVoiceInfo));
    if (signature(this.rawVoices) !== before) {
      for (const listener of this.listeners) {
        listener(updated);
      }
    }
    return updated;
  }
  speak(request, callbacks) {
    const synth = this.getSynth();
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      callbacks.onError("unavailable", "System speech is not available on this device.");
      return;
    }
    this.activeUtterance = null;
    synth.cancel();
    synth.resume();
    if (this.rawVoices.length === 0) {
      this.rawVoices = filterLocalVoices(synth.getVoices());
    }
    const match = this.rawVoices.find((v) => v.voiceURI === request.voiceId && v.localService);
    if (!match) {
      callbacks.onError("no-local-voice", NO_LOCAL_VOICE_MESSAGE);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(request.text);
    utterance.rate = clampRate2(request.rate);
    utterance.voice = match;
    utterance.lang = match.lang;
    this.activeUtterance = utterance;
    utterance.onstart = () => {
      if (this.activeUtterance !== utterance) return;
      callbacks.onStart();
    };
    utterance.onboundary = (event) => {
      if (this.activeUtterance !== utterance) return;
      const kind = event.name === "word" || event.name === "sentence" ? event.name : "other";
      callbacks.onBoundary(kind, event.charIndex, event.charLength ?? 0);
    };
    utterance.onpause = () => {
      if (this.activeUtterance !== utterance) return;
      callbacks.onPause();
    };
    utterance.onresume = () => {
      if (this.activeUtterance !== utterance) return;
      callbacks.onResume();
    };
    utterance.onend = () => {
      if (this.activeUtterance !== utterance) return;
      this.activeUtterance = null;
      callbacks.onEnd();
    };
    utterance.onerror = (event) => {
      if (this.activeUtterance !== utterance) return;
      this.activeUtterance = null;
      callbacks.onError(event.error, `Speech synthesis error: ${event.error}`);
    };
    synth.speak(utterance);
  }
  pause() {
    this.getSynth()?.pause();
  }
  resume() {
    this.getSynth()?.resume();
  }
  stop() {
    this.activeUtterance = null;
    const synth = this.getSynth();
    if (synth) {
      synth.cancel();
      synth.resume();
    }
  }
  onVoicesChanged(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  dispose() {
    this.stop();
    this.listeners.clear();
    const synth = this.getSynth();
    if (synth) {
      synth.removeEventListener("voiceschanged", this.handleVoicesChanged);
    }
  }
  getSynth() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return null;
    }
    return window.speechSynthesis;
  }
};
function signature(voices) {
  return voices.map((v) => v.voiceURI).join("\0");
}
function filterLocalVoices(voices) {
  return voices.filter((v) => v.localService);
}
function toVoiceInfo(voice) {
  return {
    id: voice.voiceURI,
    name: voice.name,
    lang: voice.lang,
    localService: voice.localService,
    isDefault: voice.default,
    quality: classifyVoiceQuality(voice.name)
  };
}
function clampRate2(rate) {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(0.5, Math.min(3, rate));
}

// src/text/markdown-extractor.ts
var DEFAULT_EXTRACTION_OPTIONS = {
  skipFrontmatter: true,
  skipCode: true,
  skipTables: true,
  readHeadings: true
};
var SpeechBuilder = class {
  chars = [];
  starts = [];
  ends = [];
  pendingSpace = false;
  pendingBlockBreak = false;
  emitChar(ch, sourceStart, sourceEnd) {
    if (ch === " " || ch === "	") {
      if (this.chars.length > 0 && !this.pendingBlockBreak) {
        this.pendingSpace = true;
      }
      return;
    }
    if (this.pendingBlockBreak && this.chars.length > 0) {
      this.pushSynthetic("\n");
      this.pendingBlockBreak = false;
      this.pendingSpace = false;
    } else if (this.pendingSpace && this.chars.length > 0) {
      this.pushSynthetic(" ");
      this.pendingSpace = false;
    }
    this.chars.push(ch);
    this.starts.push(sourceStart);
    this.ends.push(sourceEnd);
  }
  emitBlockBreak() {
    if (this.chars.length > 0) {
      this.pendingBlockBreak = true;
      this.pendingSpace = false;
    }
  }
  emitSpace() {
    if (this.chars.length > 0 && !this.pendingBlockBreak) {
      this.pendingSpace = true;
    }
  }
  build() {
    return {
      text: this.chars.join(""),
      sourceStarts: this.starts,
      sourceEnds: this.ends
    };
  }
  pushSynthetic(ch) {
    this.chars.push(ch);
    this.starts.push(-1);
    this.ends.push(-1);
  }
};
function splitLines(source) {
  const lines = [];
  let start = 0;
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === "\n") {
      const end = i > start && source[i - 1] === "\r" ? i - 1 : i;
      lines.push({ start, end, raw: source.slice(start, end) });
      start = i + 1;
    }
  }
  if (start <= source.length) {
    const end = source.length > start && source[source.length - 1] === "\r" ? source.length - 1 : source.length;
    lines.push({ start, end, raw: source.slice(start, end) });
  }
  return lines;
}
function isHorizontalRule(trimmed) {
  if (trimmed.length < 3) return false;
  let marker = "";
  let count = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === " " || ch === "	") continue;
    if (ch !== "-" && ch !== "*" && ch !== "_") return false;
    if (!marker) marker = ch;
    if (ch !== marker) return false;
    count += 1;
  }
  return count >= 3;
}
function isTableSeparatorLine(trimmed) {
  if (!trimmed.includes("-")) return false;
  let hasDash = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === "-") {
      hasDash = true;
    } else if (ch !== "|" && ch !== ":" && ch !== " " && ch !== "	") {
      return false;
    }
  }
  return hasDash && (trimmed.includes("|") || trimmed.startsWith("---"));
}
function isReferenceLinkDefinition(trimmed) {
  if (!trimmed.startsWith("[")) return false;
  const close = trimmed.indexOf("]:");
  if (close <= 1) return false;
  const rest = trimmed.slice(close + 2).trim();
  return rest.length > 0 && (/^https?:\/\//i.test(rest) || rest.startsWith("<"));
}
function parseFenceOpen(trimmed) {
  const ch = trimmed[0];
  if (ch !== "`" && ch !== "~") return null;
  let len = 0;
  while (len < trimmed.length && trimmed[len] === ch) len += 1;
  if (len < 3) return null;
  if (ch === "`" && trimmed.slice(len).includes("`")) return null;
  return { char: ch, len };
}
function isFenceClose(trimmed, fenceChar, fenceLen) {
  let len = 0;
  while (len < trimmed.length && trimmed[len] === fenceChar) len += 1;
  if (len < fenceLen) return false;
  return trimmed.slice(len).trim().length === 0;
}
function isWordChar(ch) {
  return Boolean(ch && /[A-Za-z0-9]/.test(ch));
}
function findClosingInlineCode(text, from, tickLen) {
  let i = from;
  while (i < text.length) {
    if (text[i] === "`") {
      let run = 0;
      while (i + run < text.length && text[i + run] === "`") run += 1;
      if (run === tickLen) return i;
      i += run;
      continue;
    }
    i += 1;
  }
  return -1;
}
function findMatchingParen(text, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < text.length; i += 1) {
    if (text[i] === "\\" && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}
function findMatchingBracket(text, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < text.length; i += 1) {
    if (text[i] === "\\" && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (text[i] === "[") depth += 1;
    else if (text[i] === "]") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}
function scanInline(source, start, end, baseOffset, skipCode, builder, state) {
  let i = start;
  while (i < end) {
    if (state.inHtmlComment) {
      const close = source.indexOf("-->", i);
      if (close === -1 || close + 3 > end) return;
      state.inHtmlComment = false;
      i = close + 3;
      continue;
    }
    if (state.inObsidianComment) {
      const close = source.indexOf("%%", i);
      if (close === -1 || close + 2 > end) return;
      state.inObsidianComment = false;
      i = close + 2;
      continue;
    }
    if (source.startsWith("<!--", i)) {
      const close = source.indexOf("-->", i + 4);
      if (close === -1 || close + 3 > end) {
        state.inHtmlComment = true;
        return;
      }
      i = close + 3;
      continue;
    }
    if (source.startsWith("%%", i)) {
      const close = source.indexOf("%%", i + 2);
      if (close === -1 || close + 2 > end) {
        state.inObsidianComment = true;
        return;
      }
      i = close + 2;
      continue;
    }
    const ch = source[i];
    if (ch === "\\" && i + 1 < end) {
      builder.emitChar(source[i + 1], baseOffset + i + 1, baseOffset + i + 2);
      i += 2;
      continue;
    }
    if (ch === "`") {
      let ticks = 0;
      while (i + ticks < end && source[i + ticks] === "`") ticks += 1;
      const close = findClosingInlineCode(source.slice(0, end), i + ticks, ticks);
      if (close !== -1) {
        if (!skipCode) {
          for (let j = i + ticks; j < close; j += 1) {
            builder.emitChar(source[j], baseOffset + j, baseOffset + j + 1);
          }
        }
        i = close + ticks;
        continue;
      }
    }
    if (ch === "!") {
      if (source.startsWith("![[", i)) {
        const close = source.indexOf("]]", i + 3);
        if (close !== -1 && close + 2 <= end) {
          i = close + 2;
          continue;
        }
      } else if (i + 1 < end && source[i + 1] === "[") {
        const closeBracket = findMatchingBracket(source.slice(0, end), i + 1);
        if (closeBracket !== -1 && closeBracket + 1 < end && source[closeBracket + 1] === "(") {
          const closeParen = findMatchingParen(source.slice(0, end), closeBracket + 1);
          if (closeParen !== -1) {
            i = closeParen + 1;
            continue;
          }
        }
      }
    }
    if (source.startsWith("[[", i)) {
      const close = source.indexOf("]]", i + 2);
      if (close !== -1 && close + 2 <= end) {
        const innerStart = i + 2;
        const inner = source.slice(innerStart, close);
        const pipeOffset = inner.indexOf("|");
        if (pipeOffset !== -1) {
          const aliasStart = innerStart + pipeOffset + 1;
          scanInline(source, aliasStart, close, baseOffset, skipCode, builder, state);
        } else {
          const hashOffset = inner.indexOf("#");
          if (hashOffset === 0) {
            scanInline(source, innerStart + 1, close, baseOffset, skipCode, builder, state);
          } else if (hashOffset > 0) {
            scanInline(source, innerStart, innerStart + hashOffset, baseOffset, skipCode, builder, state);
          } else {
            scanInline(source, innerStart, close, baseOffset, skipCode, builder, state);
          }
        }
        i = close + 2;
        continue;
      }
    }
    if (ch === "[") {
      const closeBracket = findMatchingBracket(source.slice(0, end), i);
      if (closeBracket !== -1 && closeBracket + 1 < end && source[closeBracket + 1] === "(") {
        const closeParen = findMatchingParen(source.slice(0, end), closeBracket + 1);
        if (closeParen !== -1) {
          scanInline(source, i + 1, closeBracket, baseOffset, skipCode, builder, state);
          i = closeParen + 1;
          continue;
        }
      }
      if (i + 1 < end && source[i + 1] === "^" && closeBracket !== -1) {
        i = closeBracket + 1;
        continue;
      }
    }
    if (ch === "<") {
      const close = source.indexOf(">", i + 1);
      if (close !== -1 && close < end) {
        const inside = source.slice(i + 1, close);
        if (/^(?:https?:\/\/|mailto:)/i.test(inside) || /^\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^>]*)?\/?$/.test(inside)) {
          i = close + 1;
          continue;
        }
      }
    }
    if ((ch === "h" || ch === "H") && /^https?:\/\//i.test(source.slice(i, end))) {
      let j = i;
      while (j < end && !/\s/.test(source[j])) j += 1;
      while (j > i && /[.,!?;:)]/.test(source[j - 1])) j -= 1;
      i = j;
      continue;
    }
    if (i + 1 < end && (ch === "*" && source[i + 1] === "*" || ch === "_" && source[i + 1] === "_" || ch === "~" && source[i + 1] === "~" || ch === "=" && source[i + 1] === "=")) {
      i += 2;
      continue;
    }
    if (ch === "*") {
      i += 1;
      continue;
    }
    if (ch === "_") {
      const prev = i > start ? source[i - 1] : void 0;
      const next = i + 1 < end ? source[i + 1] : void 0;
      if (!(isWordChar(prev) && isWordChar(next))) {
        i += 1;
        continue;
      }
    }
    if (ch === "#" && (i === start || /\s/.test(source[i - 1])) && i + 1 < end && /[A-Za-z0-9_]/.test(source[i + 1])) {
      i += 1;
      continue;
    }
    builder.emitChar(ch, baseOffset + i, baseOffset + i + 1);
    i += 1;
  }
}
function extractSpeechFromMarkdown(source, options = DEFAULT_EXTRACTION_OPTIONS) {
  const baseOffset = options.baseOffset ?? 0;
  const lines = splitLines(source);
  const builder = new SpeechBuilder();
  const inlineState = {
    inHtmlComment: false,
    inObsidianComment: false
  };
  let idx = 0;
  if (options.skipFrontmatter && lines.length > 0 && lines[0].raw.trim() === "---") {
    for (let j = 1; j < lines.length; j += 1) {
      const t = lines[j].raw.trim();
      if (t === "---" || t === "...") {
        idx = j + 1;
        break;
      }
    }
  }
  let activeFence = null;
  let inCallout = false;
  while (idx < lines.length) {
    const line = lines[idx];
    const trimmed = line.raw.trim();
    if (activeFence) {
      if (isFenceClose(trimmed, activeFence.char, activeFence.len)) {
        activeFence = null;
        builder.emitBlockBreak();
      } else if (!options.skipCode) {
        scanInline(source, line.start, line.end, baseOffset, false, builder, inlineState);
        builder.emitBlockBreak();
      }
      idx += 1;
      continue;
    }
    if (trimmed.length === 0) {
      inCallout = false;
      builder.emitBlockBreak();
      idx += 1;
      continue;
    }
    const fenceOpen = parseFenceOpen(trimmed);
    if (fenceOpen) {
      activeFence = fenceOpen;
      builder.emitBlockBreak();
      idx += 1;
      continue;
    }
    if (isHorizontalRule(trimmed) || isReferenceLinkDefinition(trimmed)) {
      builder.emitBlockBreak();
      idx += 1;
      continue;
    }
    if (options.skipTables && trimmed.includes("|") && idx + 1 < lines.length && isTableSeparatorLine(lines[idx + 1].raw.trim())) {
      builder.emitBlockBreak();
      idx += 2;
      while (idx < lines.length && lines[idx].raw.trim().includes("|")) {
        idx += 1;
      }
      continue;
    }
    let pos = line.start;
    while (pos < line.end && (source[pos] === " " || source[pos] === "	")) pos += 1;
    let isBlockquote = false;
    while (pos < line.end && source[pos] === ">") {
      isBlockquote = true;
      pos += 1;
      if (pos < line.end && source[pos] === " ") pos += 1;
    }
    if (isBlockquote && source.startsWith("[!", pos)) {
      const closeBracket = source.indexOf("]", pos + 2);
      if (closeBracket !== -1 && closeBracket < line.end) {
        inCallout = true;
        pos = closeBracket + 1;
        if (pos < line.end && (source[pos] === "+" || source[pos] === "-")) pos += 1;
        while (pos < line.end && source[pos] === " ") pos += 1;
        builder.emitBlockBreak();
        if (pos < line.end) {
          scanInline(source, pos, line.end, baseOffset, options.skipCode, builder, inlineState);
          builder.emitBlockBreak();
        }
        idx += 1;
        continue;
      }
    } else if (!isBlockquote) {
      inCallout = false;
    }
    if (source[pos] === "#") {
      let hashes = 0;
      while (pos + hashes < line.end && source[pos + hashes] === "#") hashes += 1;
      if (hashes >= 1 && hashes <= 6 && (pos + hashes === line.end || source[pos + hashes] === " ")) {
        builder.emitBlockBreak();
        if (options.readHeadings) {
          let hStart = pos + hashes;
          while (hStart < line.end && source[hStart] === " ") hStart += 1;
          let hEnd = line.end;
          while (hEnd > hStart && source[hEnd - 1] === " ") hEnd -= 1;
          let trail = hEnd;
          while (trail > hStart && source[trail - 1] === "#") trail -= 1;
          if (trail < hEnd && (trail === hStart || source[trail - 1] === " ")) {
            hEnd = trail;
            while (hEnd > hStart && source[hEnd - 1] === " ") hEnd -= 1;
          }
          scanInline(source, hStart, hEnd, baseOffset, options.skipCode, builder, inlineState);
          builder.emitBlockBreak();
        }
        idx += 1;
        continue;
      }
    }
    let isListItem = false;
    if ((source[pos] === "-" || source[pos] === "*" || source[pos] === "+") && pos + 1 < line.end && source[pos + 1] === " ") {
      isListItem = true;
      pos += 2;
    } else {
      let digits = pos;
      while (digits < line.end && source[digits] >= "0" && source[digits] <= "9") digits += 1;
      if (digits > pos && digits + 1 < line.end && (source[digits] === "." || source[digits] === ")") && source[digits + 1] === " ") {
        isListItem = true;
        pos = digits + 2;
      }
    }
    if (isListItem) {
      builder.emitBlockBreak();
      if (pos + 3 < line.end && source[pos] === "[" && (source[pos + 1] === " " || source[pos + 1] === "x" || source[pos + 1] === "X") && source[pos + 2] === "]" && source[pos + 3] === " ") {
        pos += 4;
      }
    }
    scanInline(source, pos, line.end, baseOffset, options.skipCode, builder, inlineState);
    if (isListItem || inCallout) {
      builder.emitBlockBreak();
    } else {
      builder.emitSpace();
    }
    idx += 1;
  }
  return builder.build();
}
function mapSpeechRangeToSource(extracted, speechStart, speechEnd) {
  const clampedStart = Math.max(0, Math.min(speechStart, extracted.text.length));
  const clampedEnd = Math.max(clampedStart, Math.min(speechEnd, extracted.text.length));
  let from = -1;
  let to = -1;
  for (let i = clampedStart; i < clampedEnd; i += 1) {
    const s = extracted.sourceStarts[i];
    const e = extracted.sourceEnds[i];
    if (s !== -1 && e !== -1) {
      if (from === -1) from = s;
      to = e;
    }
  }
  if (from === -1 || to === -1) return null;
  return { from, to };
}

// src/playback/controller.ts
var GROUP_MAX_SENTENCES = 3;
var GROUP_MAX_CHARS = 600;
var PARAGRAPH_MAX_CHARS = 1500;
var PlaybackController = class {
  engine;
  listeners = /* @__PURE__ */ new Set();
  state = "idle";
  sessionId = 0;
  utteranceToken = 0;
  filePath = null;
  origin = null;
  extracted = null;
  segments = [];
  currentIndex = 0;
  wordRange = null;
  highlightValid = true;
  needsRestartOnResume = false;
  rate = 1;
  voicePreference = { voiceId: "", voiceName: "", voiceLang: "" };
  activeVoice = null;
  errorMessage = null;
  chunking = "sentence";
  fallbackLocale;
  constructor(engine, options = {}) {
    this.engine = engine;
    this.fallbackLocale = options.fallbackLocale ?? "";
  }
  setChunking(mode) {
    this.chunking = mode;
  }
  getChunking() {
    return this.chunking;
  }
  resolveActiveVoice() {
    return resolveVoice(this.engine.getVoices(), this.voicePreference, this.fallbackLocale);
  }
  getSnapshot() {
    const currentSegment = this.segments.length > 0 && this.currentIndex >= 0 && this.currentIndex < this.segments.length ? this.segments[this.currentIndex] : null;
    return {
      state: this.state,
      sessionId: this.sessionId,
      filePath: this.filePath,
      origin: this.origin,
      currentIndex: this.currentIndex,
      totalSegments: this.segments.length,
      currentSegment,
      wordRange: this.wordRange,
      highlightValid: this.highlightValid,
      rate: this.rate,
      activeVoice: this.activeVoice,
      errorMessage: this.errorMessage
    };
  }
  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }
  startSession(params) {
    this.engine.stop();
    this.sessionId += 1;
    this.utteranceToken += 1;
    this.filePath = params.filePath;
    this.origin = params.origin;
    this.extracted = params.extracted;
    this.segments = params.segments;
    this.rate = params.rate;
    this.voicePreference = { ...params.voicePreference };
    this.activeVoice = this.resolveActiveVoice();
    this.wordRange = null;
    this.highlightValid = true;
    this.needsRestartOnResume = false;
    this.errorMessage = null;
    if (this.segments.length === 0) {
      this.state = "idle";
      this.currentIndex = 0;
      this.emit();
      return;
    }
    const startIdx = Math.max(0, Math.min(params.startIndex ?? 0, this.segments.length - 1));
    this.currentIndex = startIdx;
    this.speakCurrent();
  }
  togglePlayPause() {
    if (this.state === "playing" || this.state === "starting") {
      this.pause();
    } else if (this.state === "paused") {
      this.resume();
    } else if (this.state === "completed" && this.segments.length > 0) {
      this.currentIndex = 0;
      this.speakCurrent();
    }
  }
  pause() {
    if (this.state !== "playing" && this.state !== "starting") return;
    if (this.engine.capabilities.supportsPause) {
      this.state = "paused";
      this.engine.pause();
      this.emit();
    } else {
      this.utteranceToken += 1;
      this.engine.stop();
      this.needsRestartOnResume = true;
      this.state = "paused";
      this.emit();
    }
  }
  resume() {
    if (this.state !== "paused") return;
    if (this.needsRestartOnResume || !this.engine.capabilities.supportsPause) {
      this.needsRestartOnResume = false;
      this.speakCurrent();
      return;
    }
    this.state = "playing";
    this.engine.resume();
    this.emit();
  }
  stop() {
    this.sessionId += 1;
    this.utteranceToken += 1;
    this.engine.stop();
    this.state = "idle";
    this.wordRange = null;
    this.highlightValid = true;
    this.needsRestartOnResume = false;
    this.errorMessage = null;
    this.filePath = null;
    this.origin = null;
    this.extracted = null;
    this.segments = [];
    this.currentIndex = 0;
    this.emit();
  }
  next() {
    if (this.segments.length === 0) return;
    if (this.currentIndex + 1 >= this.segments.length) {
      this.utteranceToken += 1;
      this.engine.stop();
      this.state = "completed";
      this.wordRange = null;
      this.needsRestartOnResume = false;
      this.emit();
      return;
    }
    this.currentIndex += 1;
    if (this.state === "paused") {
      this.utteranceToken += 1;
      this.engine.stop();
      this.wordRange = null;
      this.highlightValid = true;
      this.needsRestartOnResume = true;
      this.emit();
      return;
    }
    this.speakCurrent();
  }
  previous() {
    if (this.segments.length === 0) return;
    this.currentIndex = Math.max(0, this.currentIndex - 1);
    if (this.state === "paused") {
      this.utteranceToken += 1;
      this.engine.stop();
      this.wordRange = null;
      this.highlightValid = true;
      this.needsRestartOnResume = true;
      this.emit();
      return;
    }
    this.speakCurrent();
  }
  repeat() {
    if (this.segments.length === 0) return;
    this.speakCurrent();
  }
  setRate(rate) {
    this.rate = rate;
    if (this.state === "playing" || this.state === "starting") {
      this.speakCurrent();
    } else if (this.state === "paused") {
      this.utteranceToken += 1;
      this.engine.stop();
      this.needsRestartOnResume = true;
      this.emit();
    } else {
      this.emit();
    }
  }
  setVoice(preference) {
    this.voicePreference = { ...preference };
    this.activeVoice = this.resolveActiveVoice();
    if (this.state === "playing" || this.state === "starting") {
      this.speakCurrent();
    } else if (this.state === "paused") {
      this.utteranceToken += 1;
      this.engine.stop();
      this.needsRestartOnResume = true;
      this.emit();
    } else {
      this.emit();
    }
  }
  /**
   * Reconciles a live document edit against the active reading session.
   * - If the current sentence still exists unchanged, shifts source offsets and continues safely.
   * - Otherwise pauses gracefully, clears invalid highlights, and positions at the nearest valid sentence
   *   so playback resumes cleanly when the user explicitly presses play.
   */
  reconcileEdit(filePath, nextExtracted, nextSegments) {
    if (!this.filePath || this.filePath !== filePath) return "ignored";
    if (this.state !== "playing" && this.state !== "starting" && this.state !== "paused") {
      return "ignored";
    }
    if (nextSegments.length === 0) {
      this.stop();
      return "stopped";
    }
    const oldSeg = this.segments[this.currentIndex];
    if (!oldSeg) {
      this.stop();
      return "stopped";
    }
    const matchedIndex = findMatchingSegment(nextSegments, oldSeg, this.currentIndex);
    if (matchedIndex !== -1) {
      const matchedSeg = nextSegments[matchedIndex];
      const delta = matchedSeg.sourceStart - oldSeg.sourceStart;
      this.extracted = nextExtracted;
      this.segments = nextSegments;
      this.currentIndex = matchedIndex;
      this.highlightValid = true;
      if (this.wordRange) {
        this.wordRange = {
          from: Math.max(matchedSeg.sourceStart, this.wordRange.from + delta),
          to: Math.min(matchedSeg.sourceEnd, this.wordRange.to + delta)
        };
      }
      this.emit();
      return "reconciled";
    }
    this.utteranceToken += 1;
    this.engine.stop();
    this.extracted = nextExtracted;
    this.segments = nextSegments;
    const nearestIdx = nextSegments.findIndex((seg) => seg.sourceEnd > oldSeg.sourceStart);
    this.currentIndex = nearestIdx === -1 ? nextSegments.length - 1 : nearestIdx;
    this.wordRange = null;
    this.highlightValid = false;
    this.needsRestartOnResume = true;
    this.state = "paused";
    this.emit();
    return "paused";
  }
  dispose() {
    this.stop();
    this.listeners.clear();
  }
  speakCurrent() {
    const segment = this.segments[this.currentIndex];
    if (!segment) {
      this.state = "completed";
      this.wordRange = null;
      this.emit();
      return;
    }
    const activeSession = this.sessionId;
    this.utteranceToken += 1;
    const activeToken = this.utteranceToken;
    this.state = "starting";
    this.wordRange = null;
    this.highlightValid = true;
    this.needsRestartOnResume = false;
    this.errorMessage = null;
    this.emit();
    const voice = this.resolveActiveVoice();
    this.activeVoice = voice;
    const chunkStart = this.currentIndex;
    const chunkEnd = this.findChunkEnd(chunkStart);
    const lastSegment = this.segments[chunkEnd];
    const chunkSpeechStart = segment.speechStart;
    const chunkText = chunkEnd === chunkStart || !this.extracted ? segment.text : this.extracted.text.slice(chunkSpeechStart, lastSegment.speechEnd);
    this.engine.speak(
      {
        text: chunkText,
        voiceId: voice?.id ?? "",
        rate: this.rate
      },
      {
        onStart: () => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          this.state = "playing";
          this.emit();
          this.prefetchAfter(chunkEnd, voice?.id ?? "");
        },
        onBoundary: (kind, charIndex, charLength) => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          if (kind !== "word" || !this.extracted) return;
          const length = charLength > 0 ? charLength : this.inferWordLength(chunkText, charIndex);
          if (length <= 0) return;
          const speechStart = chunkSpeechStart + charIndex;
          const speechEnd = speechStart + length;
          let sentence = chunkStart;
          for (let i = chunkEnd; i > chunkStart; i -= 1) {
            if (speechStart >= this.segments[i].speechStart) {
              sentence = i;
              break;
            }
          }
          this.currentIndex = sentence;
          const mapped = mapSpeechRangeToSource(this.extracted, speechStart, speechEnd);
          if (mapped) {
            this.wordRange = mapped;
            this.emit();
          }
        },
        onPause: () => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          this.state = "paused";
          this.emit();
        },
        onResume: () => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          this.state = "playing";
          this.emit();
        },
        onEnd: () => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          if (chunkEnd + 1 < this.segments.length) {
            this.currentIndex = chunkEnd + 1;
            this.speakCurrent();
          } else {
            this.state = "completed";
            this.wordRange = null;
            this.emit();
          }
        },
        onError: (code, message) => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          if (code === "interrupted" || code === "canceled") {
            this.state = "idle";
            this.wordRange = null;
            this.emit();
            return;
          }
          this.state = "error";
          this.wordRange = null;
          this.errorMessage = message;
          this.emit();
        }
      }
    );
  }
  /** Lets engines that synthesise ahead (the local voice service) prepare the next two utterances. */
  prefetchAfter(chunkEnd, voiceId) {
    if (!this.engine.prefetch || !voiceId) return;
    let start = chunkEnd + 1;
    for (let ahead = 0; ahead < 2 && start < this.segments.length; ahead += 1) {
      const end = this.findChunkEnd(start);
      const text = end === start || !this.extracted ? this.segments[start].text : this.extracted.text.slice(this.segments[start].speechStart, this.segments[end].speechEnd);
      this.engine.prefetch({ text, voiceId, rate: this.rate });
      start = end + 1;
    }
  }
  /** Last sentence index of the utterance that starts at `start`. */
  findChunkEnd(start) {
    if (this.chunking === "sentence" || !this.extracted) return start;
    const maxSentences = this.chunking === "group" ? GROUP_MAX_SENTENCES : Number.POSITIVE_INFINITY;
    const maxChars = this.chunking === "group" ? GROUP_MAX_CHARS : PARAGRAPH_MAX_CHARS;
    const text = this.extracted.text;
    const first = this.segments[start];
    let end = start;
    while (end + 1 < this.segments.length && end - start + 1 < maxSentences) {
      const next = this.segments[end + 1];
      if (text.slice(this.segments[end].speechEnd, next.speechStart).includes("\n")) break;
      if (next.speechEnd - first.speechStart > maxChars) break;
      end += 1;
    }
    return end;
  }
  isCurrent(sessionId, token) {
    return this.sessionId === sessionId && this.utteranceToken === token;
  }
  inferWordLength(text, start) {
    if (start < 0 || start >= text.length) return 0;
    let end = start;
    while (end < text.length && !/\s/.test(text[end])) end += 1;
    return end - start;
  }
  emit() {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
};
function findMatchingSegment(nextSegments, oldSeg, oldIndex) {
  let bestIdx = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < nextSegments.length; i += 1) {
    if (nextSegments[i].text !== oldSeg.text) continue;
    const distance = Math.abs(i - oldIndex);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIdx = i;
    }
  }
  return bestIdx;
}

// src/settings.ts
var import_obsidian3 = require("obsidian");

// src/settings-helpers.ts
var SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
function formatSpeed(rate) {
  const rounded = Math.round(rate * 100) / 100;
  if (Number.isInteger(rounded)) return `${rounded.toFixed(1)}\xD7`;
  return `${rounded}\xD7`;
}
var NARRATION_CHUNKING_OPTIONS = ["sentence", "group", "paragraph"];
var DEFAULT_SETTINGS = {
  voiceId: "",
  voiceName: "",
  voiceLang: "",
  speed: 1,
  highlightStyle: "sentence-word",
  followText: true,
  readHeadings: true,
  readProperties: false,
  readCode: false,
  readTables: false,
  narrationChunking: "sentence",
  localVoices: false,
  localServerUrl: "http://127.0.0.1:8880",
  devTools: false
};
function normalizeSpeed(rate) {
  if (typeof rate !== "number" || !Number.isFinite(rate)) {
    return DEFAULT_SETTINGS.speed;
  }
  let best = SPEED_OPTIONS[0];
  let bestDiff = Math.abs(rate - best);
  for (const option of SPEED_OPTIONS) {
    const diff = Math.abs(rate - option);
    if (diff < bestDiff) {
      best = option;
      bestDiff = diff;
    }
  }
  return best;
}
function migrateSettings(saved) {
  if (!saved || typeof saved !== "object") {
    return { ...DEFAULT_SETTINGS };
  }
  const readProperties = typeof saved.readProperties === "boolean" ? saved.readProperties : typeof saved.skipFrontmatter === "boolean" ? !saved.skipFrontmatter : DEFAULT_SETTINGS.readProperties;
  const readCode = typeof saved.readCode === "boolean" ? saved.readCode : typeof saved.skipCode === "boolean" ? !saved.skipCode : DEFAULT_SETTINGS.readCode;
  const readTables = typeof saved.readTables === "boolean" ? saved.readTables : typeof saved.skipTables === "boolean" ? !saved.skipTables : DEFAULT_SETTINGS.readTables;
  const readHeadings = typeof saved.readHeadings === "boolean" ? saved.readHeadings : DEFAULT_SETTINGS.readHeadings;
  const highlightStyle = saved.highlightStyle === "sentence-word" || saved.highlightStyle === "sentence" || saved.highlightStyle === "off" ? saved.highlightStyle : DEFAULT_SETTINGS.highlightStyle;
  return {
    voiceId: typeof saved.voiceId === "string" ? saved.voiceId : DEFAULT_SETTINGS.voiceId,
    voiceName: typeof saved.voiceName === "string" ? saved.voiceName : DEFAULT_SETTINGS.voiceName,
    voiceLang: typeof saved.voiceLang === "string" ? saved.voiceLang : DEFAULT_SETTINGS.voiceLang,
    speed: normalizeSpeed(saved.speed),
    highlightStyle,
    followText: typeof saved.followText === "boolean" ? saved.followText : DEFAULT_SETTINGS.followText,
    readHeadings,
    readProperties,
    readCode,
    readTables,
    narrationChunking: NARRATION_CHUNKING_OPTIONS.includes(saved.narrationChunking) ? saved.narrationChunking : DEFAULT_SETTINGS.narrationChunking,
    localVoices: saved.localVoices === true,
    localServerUrl: typeof saved.localServerUrl === "string" && saved.localServerUrl ? saved.localServerUrl : DEFAULT_SETTINGS.localServerUrl,
    devTools: saved.devTools === true
  };
}
var REGION_SHORT_NAMES = {
  GB: "UK",
  US: "US",
  AU: "Australia",
  CA: "Canada",
  IE: "Ireland",
  IN: "India",
  ZA: "South Africa",
  NZ: "New Zealand",
  FR: "France",
  ES: "Spain",
  MX: "Mexico",
  BR: "Brazil",
  PT: "Portugal",
  CN: "China",
  TW: "Taiwan",
  HK: "Hong Kong",
  DE: "Germany",
  AT: "Austria",
  CH: "Switzerland",
  BE: "Belgium",
  NL: "Netherlands"
};
function formatLanguageLabel(tag, allTags) {
  const normalized = tag.replace("_", "-");
  const [baseRaw, regionRaw] = normalized.split("-");
  const base = (baseRaw ?? normalized).toLowerCase();
  const region = regionRaw ? regionRaw.toUpperCase() : "";
  let langName = base.toUpperCase();
  try {
    const displayNames = new Intl.DisplayNames(["en"], { type: "language" });
    const resolved = displayNames.of(base);
    if (resolved) {
      langName = resolved.charAt(0).toUpperCase() + resolved.slice(1);
    }
  } catch {
  }
  const siblingRegions = new Set(
    allTags.map((t) => t.replace("_", "-").split("-")).filter(([b]) => (b ?? "").toLowerCase() === base).map(([, r]) => (r ?? "").toUpperCase()).filter(Boolean)
  );
  if (region && (siblingRegions.size > 1 || base === "en")) {
    let regionName = REGION_SHORT_NAMES[region];
    if (!regionName) {
      try {
        const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
        regionName = regionNames.of(region) ?? region;
      } catch {
        regionName = region;
      }
    }
    return `${langName} (${regionName})`;
  }
  return langName;
}
function baseLanguage(tag) {
  return tag.replace("_", "-").split("-")[0].toLowerCase();
}
function buildLanguageOptions(voices) {
  const bases = [...new Set(voices.map((v) => v.lang).filter(Boolean).map(baseLanguage))];
  const options = bases.map((code) => ({ code, label: formatLanguageLabel(code, [code]) }));
  options.sort((a, b) => a.label.localeCompare(b.label));
  return options;
}
function formatDialect(tag) {
  const region = tag.replace("_", "-").split("-")[1]?.toUpperCase();
  if (!region) return "";
  if (REGION_SHORT_NAMES[region]) return REGION_SHORT_NAMES[region];
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(region) ?? region;
  } catch {
    return region;
  }
}
function formatVoiceDisplayName(voice, showDialect = false) {
  let clean = voice.name.replace(/\s*\((?:Premium|Enhanced)\)\s*/gi, " ").replace(/\s*\([^()]*\([^()]*\)[^()]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) clean = voice.name;
  const dialect = showDialect ? formatDialect(voice.lang) : "";
  if (dialect) clean = `${clean} (${dialect})`;
  if (voice.quality === "premium") return `${clean} \u2014 Premium`;
  if (voice.quality === "enhanced") return `${clean} \u2014 Enhanced`;
  return clean;
}
var PREVIEW_SAMPLES = {
  en: "There is a pleasure in the pathless woods, there is a rapture on the lonely shore.",
  sv: "Det finns en stillhet i de obanade skogarna och en ro vid den \xF6dsliga stranden.",
  fr: "Il est un plaisir dans les bois sans chemin, une extase sur le rivage solitaire.",
  de: "Es liegt eine Freude in den pfadlosen W\xE4ldern und eine Stille am einsamen Ufer.",
  es: "Hay un placer en los bosques sin senderos y un sosiego en la orilla solitaria.",
  it: "Vi \xE8 un piacere nei boschi senza sentiero e una quiete sulla riva solitaria.",
  pt: "H\xE1 um prazer nos bosques sem caminhos e uma quietude na margem solit\xE1ria.",
  nl: "Er schuilt een vreugde in de ongebaande bossen en een stilte aan de eenzame kust.",
  da: "Der er en gl\xE6de i de ubetr\xE5dte skove og en ro ved den ensomme kyst.",
  nb: "Det finnes en glede i de ubanede skogene og en ro ved den ensomme kysten.",
  ja: "\u9053\u306A\u304D\u68EE\u306B\u306F\u559C\u3073\u304C\u3042\u308A\u3001\u4EBA\u3051\u306E\u306A\u3044\u5CB8\u8FBA\u306B\u306F\u9759\u3051\u3055\u304C\u3042\u308B\u3002"
};
function getPreviewSampleForLanguage(langTag) {
  const base = langTag.replace("_", "-").split("-")[0].toLowerCase();
  return PREVIEW_SAMPLES[base] ?? PREVIEW_SAMPLES.en;
}
function appLocale() {
  return typeof navigator !== "undefined" && navigator.language ? navigator.language : "";
}

// src/ui/player-bar.ts
var import_obsidian2 = require("obsidian");
var PlayerBar = class {
  callbacks;
  containerEl = null;
  hostContainerEl = null;
  prevBtn = null;
  repeatBtn = null;
  playPauseBtn = null;
  nextBtn = null;
  speedBtn = null;
  speedLabelEl = null;
  highlightBtn = null;
  currentRate = 1;
  highlightEnabled = true;
  collapsed = false;
  constructor(callbacks) {
    this.callbacks = callbacks;
  }
  mount(viewContainerEl, viewContentEl) {
    if (this.hostContainerEl === viewContainerEl && this.containerEl) return;
    this.unmount();
    this.hostContainerEl = viewContainerEl;
    const toolbar = viewContainerEl.createDiv({
      cls: "cicero-toolbar cicero-hidden",
      attr: {
        role: "region",
        "aria-label": "Cicero reading controls"
      }
    });
    if (viewContentEl.parentElement === viewContainerEl) {
      viewContainerEl.insertBefore(toolbar, viewContentEl);
    } else {
      viewContainerEl.prepend(toolbar);
    }
    this.containerEl = toolbar;
    const group = toolbar.createDiv({ cls: "cicero-toolbar-controls" });
    const transport = group.createDiv({ cls: "cicero-toolbar-group" });
    this.prevBtn = this.createIconButton(
      transport,
      "skip-back",
      "Previous sentence",
      () => this.callbacks.onPrevious()
    );
    this.repeatBtn = this.createIconButton(
      transport,
      "rotate-ccw",
      "Repeat sentence",
      () => this.callbacks.onRepeat()
    );
    this.playPauseBtn = this.createIconButton(
      transport,
      "circle-play",
      "Play",
      () => this.callbacks.onTogglePlayPause(),
      "cicero-play-btn"
    );
    this.nextBtn = this.createIconButton(
      transport,
      "skip-forward",
      "Next sentence",
      () => this.callbacks.onNext()
    );
    this.speedBtn = group.createEl("button", {
      cls: "cicero-speed-btn",
      attr: {
        type: "button",
        "aria-label": "Reading speed",
        "aria-haspopup": "menu",
        title: "Reading speed"
      }
    });
    this.speedLabelEl = this.speedBtn.createSpan({
      cls: "cicero-speed-value",
      text: formatSpeed(this.currentRate)
    });
    const chevronEl = this.speedBtn.createSpan({ cls: "cicero-speed-chevron" });
    (0, import_obsidian2.setIcon)(chevronEl, "chevron-down");
    this.speedBtn.addEventListener("click", (event) => {
      event.preventDefault();
      this.openSpeedMenu();
    });
    this.highlightBtn = this.createIconButton(
      group,
      "eye",
      "Hide reading highlight",
      () => this.callbacks.onToggleHighlight()
    );
    this.renderHighlightButton();
    toolbar.createDiv({ cls: "cicero-toolbar-spacer" });
    this.createIconButton(
      toolbar,
      "x",
      "Close player and stop reading",
      () => this.callbacks.onStop()
    );
  }
  isOpen() {
    return Boolean(this.containerEl && !this.collapsed && !this.containerEl.hasClass("cicero-hidden"));
  }
  setCollapsed(collapsed, snapshot) {
    this.collapsed = collapsed;
    this.update(snapshot);
  }
  setHighlightEnabled(enabled) {
    this.highlightEnabled = enabled;
    this.renderHighlightButton();
  }
  update(snapshot) {
    if (!this.containerEl) return;
    const visible = snapshot.state !== "idle" && !this.collapsed;
    this.containerEl.toggleClass("cicero-hidden", !visible);
    if (!visible) return;
    this.currentRate = snapshot.rate;
    const isPlaying = snapshot.state === "playing" || snapshot.state === "starting";
    if (this.playPauseBtn) {
      this.playPauseBtn.empty();
      (0, import_obsidian2.setIcon)(this.playPauseBtn, isPlaying ? "circle-pause" : "circle-play");
      const label = isPlaying ? "Pause" : "Play";
      this.playPauseBtn.setAttribute("aria-label", label);
      this.playPauseBtn.setAttribute("title", label);
    }
    if (this.prevBtn) {
      this.prevBtn.disabled = snapshot.totalSegments === 0 || snapshot.currentIndex <= 0;
    }
    if (this.repeatBtn) {
      this.repeatBtn.disabled = snapshot.totalSegments === 0;
    }
    if (this.nextBtn) {
      this.nextBtn.disabled = snapshot.totalSegments === 0 || snapshot.currentIndex + 1 >= snapshot.totalSegments;
    }
    if (this.speedLabelEl) {
      this.speedLabelEl.setText(formatSpeed(snapshot.rate));
    }
    this.renderHighlightButton();
  }
  unmount() {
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
  renderHighlightButton() {
    if (!this.highlightBtn) return;
    this.highlightBtn.empty();
    (0, import_obsidian2.setIcon)(this.highlightBtn, this.highlightEnabled ? "eye" : "eye-off");
    const label = this.highlightEnabled ? "Hide reading highlight" : "Show reading highlight";
    this.highlightBtn.setAttribute("aria-label", label);
    this.highlightBtn.setAttribute("title", label);
    this.highlightBtn.setAttribute("aria-pressed", String(this.highlightEnabled));
  }
  openSpeedMenu() {
    if (!this.speedBtn) return;
    const menu = new import_obsidian2.Menu();
    const active = findClosestSpeed(this.currentRate);
    for (const rate of SPEED_OPTIONS) {
      menu.addItem((item) => {
        item.setTitle(formatSpeed(rate)).setChecked(rate === active).onClick(() => {
          this.callbacks.onRateChange(rate);
        });
      });
    }
    const rect = this.speedBtn.getBoundingClientRect();
    menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
  }
  createIconButton(parent, icon, label, onClick, extraClass) {
    const cls = extraClass ? `cicero-icon-btn ${extraClass} clickable-icon` : "cicero-icon-btn clickable-icon";
    const btn = parent.createEl("button", {
      cls,
      attr: { type: "button", "aria-label": label, title: label }
    });
    (0, import_obsidian2.setIcon)(btn, icon);
    btn.addEventListener("click", onClick);
    return btn;
  }
};
function findClosestSpeed(rate) {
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

// src/settings.ts
function toVoicePreference(settings) {
  return {
    voiceId: settings.voiceId,
    voiceName: settings.voiceName,
    voiceLang: settings.voiceLang
  };
}
function toExtractionOptions(settings, baseOffset = 0) {
  return {
    skipFrontmatter: !settings.readProperties,
    skipCode: !settings.readCode,
    skipTables: !settings.readTables,
    readHeadings: settings.readHeadings,
    baseOffset
  };
}
var CiceroSettingTab = class extends import_obsidian3.PluginSettingTab {
  host;
  selectedLanguage = "";
  sampleText = "";
  sampleEditedByUser = false;
  languageSelectEl = null;
  voiceSelectEl = null;
  previewInputEl = null;
  previewBtnEl = null;
  unsubscribeVoices = null;
  constructor(app, plugin) {
    super(app, plugin);
    this.host = plugin;
  }
  getSettingDefinitions() {
    return [
      {
        name: "Cicero overview",
        searchable: false,
        render: (setting) => this.renderIntro(setting)
      },
      {
        type: "group",
        name: "Voice",
        items: [
          {
            name: "Language",
            render: (setting) => this.configureLanguageSetting(setting)
          },
          {
            name: "Voice",
            render: (setting) => this.configureVoiceSetting(setting)
          },
          {
            name: "Voice preview",
            searchable: false,
            render: (setting) => this.renderPreviewSetting(setting)
          },
          {
            name: "Local voices",
            render: (setting) => this.configureLocalVoicesSetting(setting)
          },
          {
            name: "Better voices",
            desc: "Download Enhanced and Premium voices.",
            render: (setting) => this.renderBetterVoices(setting)
          }
        ]
      },
      {
        type: "group",
        name: "Reading",
        items: [
          {
            name: "Reading speed",
            render: (setting) => this.configureSpeedSetting(setting)
          },
          {
            name: "Highlight",
            render: (setting) => this.configureHighlightSetting(setting)
          },
          {
            name: "Follow text",
            desc: "Scroll with the spoken passage.",
            render: (setting) => this.configureToggleSetting(setting, "followText")
          }
        ]
      },
      {
        type: "group",
        name: "Content",
        items: [
          {
            name: "Content summary",
            searchable: false,
            render: (setting) => this.renderContentIntro(setting)
          },
          {
            name: "Headings",
            render: (setting) => this.configureToggleSetting(setting, "readHeadings")
          },
          {
            name: "Properties",
            render: (setting) => this.configureToggleSetting(setting, "readProperties")
          },
          {
            name: "Code",
            render: (setting) => this.configureToggleSetting(setting, "readCode")
          },
          {
            name: "Tables",
            render: (setting) => this.configureToggleSetting(setting, "readTables")
          }
        ]
      },
      {
        name: "Privacy",
        searchable: false,
        render: (setting) => this.renderPrivacyFooter(setting)
      }
    ];
  }
  display() {
    this.renderLegacy();
  }
  hide() {
    this.host.stopPreview();
    this.unsubscribeVoices?.();
    this.unsubscribeVoices = null;
    this.languageSelectEl = null;
    this.voiceSelectEl = null;
    this.previewInputEl = null;
    this.previewBtnEl = null;
  }
  renderLegacy() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("cicero-settings");
    this.renderIntro(new import_obsidian3.Setting(containerEl));
    new import_obsidian3.Setting(containerEl).setName("Voice").setHeading();
    this.configureLanguageSetting(new import_obsidian3.Setting(containerEl).setName("Language"));
    this.configureVoiceSetting(new import_obsidian3.Setting(containerEl).setName("Voice"));
    this.renderPreviewSetting(new import_obsidian3.Setting(containerEl));
    this.configureLocalVoicesSetting(new import_obsidian3.Setting(containerEl).setName("Local voices"));
    this.renderBetterVoices(new import_obsidian3.Setting(containerEl));
    new import_obsidian3.Setting(containerEl).setName("Reading").setHeading();
    this.configureSpeedSetting(new import_obsidian3.Setting(containerEl).setName("Reading speed"));
    this.configureHighlightSetting(new import_obsidian3.Setting(containerEl).setName("Highlight"));
    this.configureToggleSetting(
      new import_obsidian3.Setting(containerEl).setName("Follow text").setDesc("Scroll with the spoken passage."),
      "followText"
    );
    new import_obsidian3.Setting(containerEl).setName("Content").setHeading();
    this.renderContentIntro(new import_obsidian3.Setting(containerEl));
    this.configureToggleSetting(new import_obsidian3.Setting(containerEl).setName("Headings"), "readHeadings");
    this.configureToggleSetting(new import_obsidian3.Setting(containerEl).setName("Properties"), "readProperties");
    this.configureToggleSetting(new import_obsidian3.Setting(containerEl).setName("Code"), "readCode");
    this.configureToggleSetting(new import_obsidian3.Setting(containerEl).setName("Tables"), "readTables");
    this.renderPrivacyFooter(new import_obsidian3.Setting(containerEl));
  }
  ensureInitialVoiceState() {
    if (!this.unsubscribeVoices) {
      this.unsubscribeVoices = this.host.engine.onVoicesChanged((updated) => this.repopulate(updated));
    }
    const voices = this.host.engine.getVoices();
    const resolved = resolveVoice(voices, toVoicePreference(this.host.settings), appLocale());
    if (!this.selectedLanguage) {
      this.selectedLanguage = baseLanguage(resolved?.lang || voices[0]?.lang || "en");
    }
    if (!this.sampleText) {
      this.sampleText = getPreviewSampleForLanguage(this.selectedLanguage);
    }
    return voices;
  }
  renderIntro(setting) {
    setting.settingEl.addClass("cicero-setting-block", "cicero-setting-intro");
    setting.infoEl.empty();
    setting.controlEl.remove();
    setting.infoEl.createEl("p", {
      cls: "cicero-intro-subtitle",
      text: "Listen to your notes. Privately, on your device."
    });
  }
  configureLanguageSetting(setting) {
    const voices = this.ensureInitialVoiceState();
    setting.addDropdown((drop) => {
      this.languageSelectEl = drop.selectEl;
      this.populateLanguages(voices);
      drop.onChange(async (value) => {
        this.selectedLanguage = value;
        const allVoices = this.host.engine.getVoices();
        const matching = allVoices.filter((v) => baseLanguage(v.lang) === value);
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
  configureVoiceSetting(setting) {
    const voices = this.ensureInitialVoiceState();
    setting.addDropdown((drop) => {
      this.voiceSelectEl = drop.selectEl;
      const filtered = this.getVoicesForSelectedLanguage(voices);
      this.populateVoicesForLanguage(filtered);
      drop.onChange(async (value) => {
        this.host.applyVoiceChange(value);
        await this.host.saveSettings();
      });
    });
  }
  renderPreviewSetting(setting) {
    this.ensureInitialVoiceState();
    setting.settingEl.addClass("cicero-setting-block", "cicero-preview-row");
    setting.infoEl.empty();
    setting.controlEl.remove();
    const box = setting.infoEl.createDiv({ cls: "cicero-preview-box" });
    const header = box.createDiv({ cls: "cicero-preview-header" });
    header.createSpan({ cls: "cicero-preview-label", text: "Voice preview" });
    const btn = header.createEl("button", {
      cls: "cicero-preview-btn clickable-icon",
      attr: { type: "button", "aria-label": "Play voice preview", title: "Play voice preview" }
    });
    this.previewBtnEl = btn;
    this.updatePreviewButton(this.host.isPreviewPlaying());
    btn.addEventListener("click", () => {
      const text = (this.previewInputEl?.value ?? this.sampleText).trim() || getPreviewSampleForLanguage(this.selectedLanguage);
      this.host.togglePreview(text, (playing) => {
        this.updatePreviewButton(playing);
      });
    });
    const input = box.createEl("textarea", {
      cls: "cicero-preview-input",
      attr: {
        rows: "2",
        "aria-label": "Voice preview text"
      }
    });
    input.value = this.sampleText;
    input.addEventListener("input", () => {
      this.sampleText = input.value;
      this.sampleEditedByUser = true;
    });
    this.previewInputEl = input;
  }
  renderBetterVoices(setting) {
    setting.settingEl.addClass("cicero-better-voices-row");
    setting.setName("Better voices");
    setting.setDesc(
      createFragment((frag) => {
        frag.appendText("Apple offers free Enhanced and Premium voices. Download them in your device settings.");
        frag.createDiv({ cls: "cicero-better-voices-steps", text: downloadInstructions() });
      })
    );
    if (import_obsidian3.Platform.isMacOS) {
      setting.addButton(
        (button) => button.setButtonText("Download voices \u2197").onClick(() => {
          window.open("https://support.apple.com/guide/mac-help/mchlp2290/mac");
        })
      );
    }
    setting.addButton(
      (button) => button.setButtonText("Refresh voices").onClick(() => {
        const updated = this.host.refreshVoices();
        this.repopulate(updated);
        const better = updated.filter((v) => v.quality !== "unknown").length;
        const local = updated.filter((v) => v.source === "local-server").length;
        new import_obsidian3.Notice(
          `Found ${updated.length - local} system voices, ${better} Enhanced or Premium${local ? `, and ${local} local voices` : ""}.`
        );
      })
    );
  }
  configureLocalVoicesSetting(setting) {
    if (!import_obsidian3.Platform.isDesktopApp) {
      setting.settingEl.hide();
      return;
    }
    setting.setDesc("Add voices from a voice service running on this computer. Your notes stay on this device.");
    setting.addToggle((toggle) => {
      toggle.setValue(this.host.settings.localVoices).onChange(async (value) => {
        const local = await this.host.setLocalVoicesEnabled(value);
        this.repopulate(this.host.engine.getVoices());
        if (value) {
          new import_obsidian3.Notice(
            local.length > 0 ? `Found ${local.length} local voices.` : "The local voice service is not running on this computer."
          );
        }
      });
    });
  }
  repopulate(voices) {
    this.populateLanguages(voices);
    this.populateVoicesForLanguage(this.getVoicesForSelectedLanguage(voices));
  }
  configureSpeedSetting(setting) {
    setting.addDropdown((drop) => {
      drop.selectEl.addClass("cicero-mono-select");
      for (const rate of SPEED_OPTIONS) {
        drop.addOption(String(rate), formatSpeed(rate));
      }
      drop.setValue(String(this.host.settings.speed));
      drop.onChange(async (value) => {
        const parsed = Number.parseFloat(value);
        if (Number.isFinite(parsed)) {
          this.host.settings.speed = parsed;
          this.host.applyRateChange(parsed);
          await this.host.saveSettings();
        }
      });
    });
  }
  configureHighlightSetting(setting) {
    const supportsWord = this.host.engine.capabilities.supportsWordBoundary;
    setting.addDropdown((drop) => {
      if (supportsWord) {
        drop.addOption("sentence-word", "Sentence and word");
      }
      drop.addOption("sentence", "Sentence");
      drop.addOption("off", "Off");
      const current = !supportsWord && this.host.settings.highlightStyle === "sentence-word" ? "sentence" : this.host.settings.highlightStyle;
      drop.setValue(current);
      drop.onChange(async (value) => {
        this.host.settings.highlightStyle = value;
        await this.host.saveSettings();
      });
    });
  }
  renderContentIntro(setting) {
    setting.settingEl.addClass("cicero-setting-block", "cicero-section-desc-row");
    setting.infoEl.empty();
    setting.controlEl.remove();
    setting.infoEl.createEl("p", {
      cls: "cicero-section-desc",
      text: "Choose what Cicero reads aloud."
    });
  }
  configureToggleSetting(setting, key) {
    setting.addToggle((toggle) => {
      toggle.setValue(this.host.settings[key]).onChange(async (value) => {
        this.host.settings[key] = value;
        await this.host.saveSettings();
      });
    });
  }
  renderPrivacyFooter(setting) {
    setting.settingEl.addClass("cicero-setting-block", "cicero-privacy-row");
    setting.infoEl.empty();
    setting.controlEl.remove();
    const footer = setting.infoEl.createDiv({ cls: "cicero-privacy-footer" });
    const iconSpan = footer.createSpan({ cls: "cicero-privacy-icon" });
    (0, import_obsidian3.setIcon)(iconSpan, "shield-check");
    footer.createSpan({ text: "Your notes never leave your device." });
  }
  populateLanguages(voices) {
    if (!this.languageSelectEl) return;
    this.languageSelectEl.empty();
    const languages = buildLanguageOptions(voices);
    if (languages.length === 0) {
      this.languageSelectEl.createEl("option", { value: "", text: "System default" });
      return;
    }
    if (!languages.some((l) => l.code === this.selectedLanguage)) {
      const resolved = resolveVoice(voices, toVoicePreference(this.host.settings), appLocale());
      this.selectedLanguage = resolved ? baseLanguage(resolved.lang) : languages[0].code;
    }
    for (const lang of languages) {
      this.languageSelectEl.createEl("option", { value: lang.code, text: lang.label });
    }
    this.languageSelectEl.value = this.selectedLanguage;
  }
  getVoicesForSelectedLanguage(voices) {
    if (!this.selectedLanguage) return voices;
    return voices.filter((v) => baseLanguage(v.lang) === this.selectedLanguage);
  }
  populateVoicesForLanguage(voices) {
    if (!this.voiceSelectEl) return;
    this.voiceSelectEl.empty();
    if (voices.length === 0) {
      this.voiceSelectEl.createEl("option", { value: "", text: "No on-device voices" });
      return;
    }
    const isLocal = (v) => v.source === "local-server";
    const groups = [
      ["Local voices", voices.filter(isLocal)],
      ["Premium", voices.filter((v) => !isLocal(v) && v.quality === "premium")],
      ["Enhanced", voices.filter((v) => !isLocal(v) && v.quality === "enhanced")],
      ["Other voices", voices.filter((v) => !isLocal(v) && v.quality === "unknown")]
    ];
    const showDialect = new Set(voices.map((v) => v.lang)).size > 1;
    const useGroups = groups.filter(([, list]) => list.length > 0).length > 1;
    for (const [label, list] of groups) {
      if (list.length === 0) continue;
      const parent = useGroups ? this.voiceSelectEl.createEl("optgroup", { attr: { label } }) : this.voiceSelectEl;
      for (const voice of list) {
        parent.createEl("option", { value: voice.id, text: formatVoiceDisplayName(voice, showDialect) });
      }
    }
    const resolved = resolveVoice(voices, toVoicePreference(this.host.settings), appLocale());
    this.voiceSelectEl.value = resolved?.id ?? voices[0].id;
  }
  updatePreviewButton(playing) {
    if (!this.previewBtnEl) return;
    this.previewBtnEl.empty();
    (0, import_obsidian3.setIcon)(this.previewBtnEl, playing ? "circle-stop" : "circle-play");
    const label = playing ? "Stop voice preview" : "Play voice preview";
    this.previewBtnEl.setAttribute("aria-label", label);
    this.previewBtnEl.setAttribute("title", label);
  }
};
function downloadInstructions() {
  if (import_obsidian3.Platform.isIosApp) {
    return "Settings \u2192 Accessibility \u2192 Read & Speak \u2192 Voices (Spoken Content on iOS 18 and earlier). Not every voice is available to Cicero; restart Obsidian if a new voice does not appear.";
  }
  if (import_obsidian3.Platform.isMacOS) {
    return "System Settings \u2192 Accessibility \u2192 Read & Speak (Spoken Content on macOS 15 and earlier) \u2192 System voice \u2192 Manage Voices. Not every voice is available to Cicero; restart Obsidian if a new voice does not appear.";
  }
  return "Install voices in your system speech settings, then refresh voices here.";
}

// src/text/segmenter.ts
var DEFAULT_MAX_LENGTH = 280;
function splitSentencesFallback(block, blockStart) {
  const spans = [];
  let cursor = 0;
  for (let i = 0; i < block.length; i += 1) {
    const ch = block[i];
    if (ch !== "." && ch !== "!" && ch !== "?" && ch !== "\u2026") continue;
    let end = i + 1;
    while (end < block.length && /[.!?…"')\]”’]/.test(block[end])) {
      end += 1;
    }
    if (end === block.length || /\s/.test(block[end])) {
      spans.push({ start: blockStart + cursor, end: blockStart + end });
      cursor = end;
      while (cursor < block.length && /\s/.test(block[cursor])) cursor += 1;
      i = cursor - 1;
    }
  }
  if (cursor < block.length) {
    spans.push({ start: blockStart + cursor, end: blockStart + block.length });
  }
  return spans;
}
function splitSentencesIntl(block, blockStart, locale) {
  const SegmenterCtor = Intl.Segmenter;
  if (!SegmenterCtor) {
    return splitSentencesFallback(block, blockStart);
  }
  const segmenter = new SegmenterCtor(locale, { granularity: "sentence" });
  const spans = [];
  for (const part of segmenter.segment(block)) {
    spans.push({
      start: blockStart + part.index,
      end: blockStart + part.index + part.segment.length
    });
  }
  return spans;
}
function splitLongSpan(text, span, maxLength) {
  if (span.end - span.start <= maxLength) return [span];
  const result = [];
  let cursor = span.start;
  while (span.end - cursor > maxLength) {
    const windowEnd = cursor + maxLength;
    let splitAt = -1;
    const minClause = cursor + Math.floor(maxLength * 0.4);
    for (let i = windowEnd; i >= minClause; i -= 1) {
      const ch = text[i - 1];
      if (ch === ";" || ch === ":" || ch === "," || ch === "\u2014" || ch === "\u2013") {
        splitAt = i;
        break;
      }
    }
    if (splitAt === -1) {
      for (let i = windowEnd; i > cursor; i -= 1) {
        if (/\s/.test(text[i])) {
          splitAt = i;
          break;
        }
      }
    }
    if (splitAt === -1 || splitAt <= cursor) {
      splitAt = windowEnd;
    }
    result.push({ start: cursor, end: splitAt });
    cursor = splitAt;
    while (cursor < span.end && /\s/.test(text[cursor])) cursor += 1;
  }
  if (cursor < span.end) {
    result.push({ start: cursor, end: span.end });
  }
  return result;
}
function segmentSpeech(extracted, options = {}) {
  const maxLength = options.maxLength ?? DEFAULT_MAX_LENGTH;
  const text = extracted.text;
  if (!text.trim()) return [];
  const blocks = [];
  let blockStart = 0;
  for (let i = 0; i <= text.length; i += 1) {
    if (i === text.length || text[i] === "\n") {
      if (i > blockStart) {
        blocks.push({ start: blockStart, end: i });
      }
      blockStart = i + 1;
    }
  }
  const segments = [];
  for (const block of blocks) {
    const slice = text.slice(block.start, block.end);
    const rawSpans = options.useFallbackOnly ? splitSentencesFallback(slice, block.start) : splitSentencesIntl(slice, block.start, options.locale);
    for (const raw of rawSpans) {
      const boundedSpans = splitLongSpan(text, raw, maxLength);
      for (const bounded of boundedSpans) {
        let s = bounded.start;
        let e = bounded.end;
        while (s < e && /\s/.test(text[s])) s += 1;
        while (e > s && /\s/.test(text[e - 1])) e -= 1;
        if (s >= e) continue;
        const segmentText = text.slice(s, e);
        const mapped = mapSpeechRangeToSource(extracted, s, e);
        if (!mapped) continue;
        segments.push({
          index: segments.length,
          text: segmentText,
          speechStart: s,
          speechEnd: e,
          sourceStart: mapped.from,
          sourceEnd: mapped.to
        });
      }
    }
  }
  return segments;
}

// src/main.ts
var WAVEFORM_ICON_ID = "cicero-waveform";
var WAVEFORM_ICON_SVG = '<path d="M16 40v20M33 18v64M50 32v36M67 24v52M84 40v20" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>';
var CiceroPlugin = class extends import_obsidian4.Plugin {
  settings = { ...DEFAULT_SETTINGS };
  engine;
  localEngine;
  controller;
  playerBar;
  highlightBridge;
  unsubscribeController = null;
  userScrolledAway = false;
  lastFollowedSegmentIndex = -1;
  lastSelectionRange = null;
  previewActive = false;
  previewToken = 0;
  previewStateCallback = null;
  headerActions = /* @__PURE__ */ new Map();
  activePlaybackView = null;
  lastSnapshotState = "idle";
  lastEnabledHighlightStyle = "sentence-word";
  async onload() {
    await this.loadSettings();
    (0, import_obsidian4.addIcon)(WAVEFORM_ICON_ID, WAVEFORM_ICON_SVG);
    if (this.settings.highlightStyle !== "off") {
      this.lastEnabledHighlightStyle = this.settings.highlightStyle;
    }
    this.localEngine = new LocalServerEngine(
      isLoopbackUrl(this.settings.localServerUrl) ? this.settings.localServerUrl : DEFAULT_SETTINGS.localServerUrl
    );
    this.engine = new CombinedEngine(new WebSpeechEngine(), this.localEngine);
    this.engine.setLocalEnabled(this.settings.localVoices && import_obsidian4.Platform.isDesktopApp);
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
      onRateChange: (rate) => {
        this.settings.speed = rate;
        this.applyRateChange(rate);
        void this.saveSettings();
      },
      onToggleHighlight: () => this.toggleHighlightVisibility(),
      onStop: () => this.stopPlayback()
    });
    this.playerBar.setHighlightEnabled(this.settings.highlightStyle !== "off");
    this.unsubscribeController = this.controller.subscribe((snapshot) => {
      this.handleSnapshot(snapshot);
    });
    this.registerDomEvent(window, "focus", () => {
      this.engine.refreshVoices();
    });
    if (this.settings.devTools) {
      this.addCommand({
        id: "dev-cycle-narration-chunking",
        name: "Developer: cycle narration chunking",
        callback: () => this.cycleNarrationChunking()
      });
    }
    this.registerEditorExtension(createCiceroHighlightExtension(this.highlightBridge));
    this.addSettingTab(new CiceroSettingTab(this.app, this));
    this.addRibbonIcon(WAVEFORM_ICON_ID, "Read note with Cicero", () => {
      const view = this.app.workspace.getActiveViewOfType(import_obsidian4.MarkdownView);
      if (!view) {
        new import_obsidian4.Notice("Open a note to read aloud.");
        return;
      }
      this.handleHeaderTrigger(view);
    });
    this.addCommand({
      id: "read-selection",
      name: "Read selection",
      editorCheckCallback: (checking, _editor, ctx) => {
        const view = ctx instanceof import_obsidian4.MarkdownView ? ctx : this.app.workspace.getActiveViewOfType(import_obsidian4.MarkdownView);
        if (!view || !view.editor.somethingSelected()) return false;
        if (!checking) this.readSelection(view);
        return true;
      }
    });
    this.addCommand({
      id: "read-note",
      name: "Read note",
      editorCheckCallback: (checking, _editor, ctx) => {
        const view = ctx instanceof import_obsidian4.MarkdownView ? ctx : this.app.workspace.getActiveViewOfType(import_obsidian4.MarkdownView);
        if (!view) return false;
        if (!checking) this.readNote(view);
        return true;
      }
    });
    this.addCommand({
      id: "read-from-cursor",
      name: "Read from cursor",
      editorCheckCallback: (checking, _editor, ctx) => {
        const view = ctx instanceof import_obsidian4.MarkdownView ? ctx : this.app.workspace.getActiveViewOfType(import_obsidian4.MarkdownView);
        if (!view) return false;
        if (!checking) this.readFromCursor(view);
        return true;
      }
    });
    this.addCommand({
      id: "toggle-play-pause",
      name: "Play or pause",
      callback: () => {
        const snap = this.controller.getSnapshot();
        if (snap.state === "idle") {
          const view = this.app.workspace.getActiveViewOfType(import_obsidian4.MarkdownView);
          if (!view) {
            new import_obsidian4.Notice("Open a note to read aloud.");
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
      }
    });
    this.addCommand({
      id: "stop",
      name: "Stop reading",
      callback: () => this.stopPlayback()
    });
    this.addCommand({
      id: "previous-sentence",
      name: "Previous sentence",
      callback: () => {
        this.userScrolledAway = false;
        this.controller.previous();
      }
    });
    this.addCommand({
      id: "repeat-sentence",
      name: "Repeat sentence",
      callback: () => {
        this.userScrolledAway = false;
        this.controller.repeat();
      }
    });
    this.addCommand({
      id: "next-sentence",
      name: "Next sentence",
      callback: () => {
        this.userScrolledAway = false;
        this.controller.next();
      }
    });
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, info) => {
        const view = info instanceof import_obsidian4.MarkdownView ? info : this.app.workspace.getActiveViewOfType(import_obsidian4.MarkdownView);
        if (!view) return;
        if (editor.somethingSelected()) {
          menu.addItem((item) => {
            item.setTitle("Read selection with Cicero").setIcon(WAVEFORM_ICON_ID).onClick(() => this.readSelection(view));
          });
        }
        menu.addItem((item) => {
          item.setTitle("Read from here with Cicero").setIcon(WAVEFORM_ICON_ID).onClick(() => this.readFromCursor(view));
        });
      })
    );
    this.registerEvent(
      this.app.workspace.on("editor-change", (editor, info) => {
        const filePath = info.file?.path;
        if (!filePath) return;
        const snap = this.controller.getSnapshot();
        if (snap.filePath !== filePath || snap.state === "idle") return;
        const fullText = editor.getValue();
        let source = fullText;
        let baseOffset = 0;
        let skipFrontmatter = !this.settings.readProperties;
        if (snap.origin === "selection" && this.lastSelectionRange) {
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
          locale: this.settings.voiceLang || void 0
        });
        const result = this.controller.reconcileEdit(filePath, nextExtracted, nextSegments);
        if (result === "stopped") {
          this.highlightBridge.setTargetContainer(null);
          this.playerBar.unmount();
        }
      })
    );
    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        this.stopIfNoteChanged(file?.path ?? null);
      })
    );
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", (leaf) => {
        const view = leaf?.view;
        if (view instanceof import_obsidian4.MarkdownView) this.stopIfNoteChanged(view.file?.path ?? null);
        this.syncHeaderActions();
      })
    );
    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        this.syncHeaderActions();
      })
    );
    this.app.workspace.onLayoutReady(() => {
      this.syncHeaderActions();
    });
  }
  onunload() {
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
  async loadSettings() {
    const saved = await this.loadData();
    this.settings = migrateSettings(saved);
  }
  async saveSettings() {
    if (this.settings.highlightStyle !== "off") {
      this.lastEnabledHighlightStyle = this.settings.highlightStyle;
    }
    this.playerBar?.setHighlightEnabled(this.settings.highlightStyle !== "off");
    await this.saveData(this.settings);
    this.handleSnapshot(this.controller.getSnapshot());
  }
  toggleHighlightVisibility() {
    if (this.settings.highlightStyle === "off") {
      this.settings.highlightStyle = this.lastEnabledHighlightStyle;
    } else {
      this.lastEnabledHighlightStyle = this.settings.highlightStyle;
      this.settings.highlightStyle = "off";
    }
    void this.saveSettings();
  }
  applyRateChange(rate) {
    this.controller.setRate(rate);
  }
  applyVoiceChange(voiceId) {
    const voice = this.engine.getVoices().find((v) => v.id === voiceId);
    this.settings.voiceId = voice?.id ?? voiceId;
    this.settings.voiceName = voice?.name ?? "";
    this.settings.voiceLang = voice?.lang ?? "";
    this.controller.setVoice(toVoicePreference(this.settings));
  }
  refreshVoices() {
    return this.engine.refreshVoices();
  }
  async setLocalVoicesEnabled(enabled) {
    this.settings.localVoices = enabled;
    await this.saveSettings();
    this.engine.setLocalEnabled(enabled);
    return enabled ? this.localEngine.loadVoices() : [];
  }
  isPreviewPlaying() {
    return this.previewActive;
  }
  togglePreview(sampleText, onStateChange) {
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
    const finish = () => {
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
        voiceId: voice?.id ?? "",
        rate: this.settings.speed
      },
      {
        onStart: () => void 0,
        onBoundary: () => void 0,
        onPause: () => void 0,
        onResume: () => void 0,
        onEnd: finish,
        onError: (_code, message) => {
          if (this.previewToken === token) new import_obsidian4.Notice(message);
          finish();
        }
      }
    );
  }
  stopPreview() {
    if (!this.previewActive) return;
    this.previewToken += 1;
    this.previewActive = false;
    this.engine.stop();
    const cb = this.previewStateCallback;
    this.previewStateCallback = null;
    cb?.(false);
  }
  readSelection(view) {
    const editor = view.editor;
    const fromOffset = editor.posToOffset(editor.getCursor("from"));
    const toOffset = editor.posToOffset(editor.getCursor("to"));
    if (toOffset <= fromOffset) {
      new import_obsidian4.Notice("Select some text to read aloud.");
      return;
    }
    const fullText = editor.getValue();
    const selectedText = fullText.slice(fromOffset, toOffset);
    const options = toExtractionOptions(this.settings, fromOffset);
    if (fromOffset > 0) options.skipFrontmatter = false;
    const extracted = extractSpeechFromMarkdown(selectedText, options);
    const segments = segmentSpeech(extracted, { locale: this.settings.voiceLang || void 0 });
    if (segments.length === 0) {
      new import_obsidian4.Notice("No readable text found in selection.");
      return;
    }
    this.lastSelectionRange = { from: fromOffset, to: toOffset };
    this.startInView(view, "selection", extracted, segments, 0);
  }
  readNote(view) {
    const fullText = view.editor.getValue();
    const extracted = extractSpeechFromMarkdown(fullText, toExtractionOptions(this.settings, 0));
    const segments = segmentSpeech(extracted, { locale: this.settings.voiceLang || void 0 });
    if (segments.length === 0) {
      new import_obsidian4.Notice("No readable text found in this note.");
      return;
    }
    this.lastSelectionRange = null;
    this.startInView(view, "note", extracted, segments, 0);
  }
  readFromCursor(view) {
    const fullText = view.editor.getValue();
    const cursorOffset = view.editor.posToOffset(view.editor.getCursor());
    const extracted = extractSpeechFromMarkdown(fullText, toExtractionOptions(this.settings, 0));
    const segments = segmentSpeech(extracted, { locale: this.settings.voiceLang || void 0 });
    if (segments.length === 0) {
      new import_obsidian4.Notice("No readable text found in this note.");
      return;
    }
    this.lastSelectionRange = null;
    const startIndex = segments.findIndex((seg) => seg.sourceEnd > cursorOffset);
    this.startInView(view, "cursor", extracted, segments, startIndex === -1 ? 0 : startIndex);
  }
  startInView(view, origin, extracted, segments, startIndex) {
    this.stopPreview();
    const filePath = view.file?.path ?? "";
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
      voicePreference: toVoicePreference(this.settings)
    });
    this.updateHeaderActionStates(this.controller.getSnapshot());
  }
  handleHeaderTrigger(view) {
    const snap = this.controller.getSnapshot();
    const filePath = view.file?.path ?? "";
    if (snap.state !== "idle" && snap.filePath === filePath) {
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
  syncHeaderActions() {
    const liveViews = /* @__PURE__ */ new Set();
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof import_obsidian4.MarkdownView) {
        liveViews.add(leaf.view);
        if (!this.headerActions.has(leaf.view)) {
          const btn = leaf.view.addAction(WAVEFORM_ICON_ID, "Read aloud with Cicero", () => {
            this.handleHeaderTrigger(leaf.view);
          });
          btn.addClass("cicero-header-action");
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
  updateHeaderActionStates(snapshot) {
    const isPlaying = snapshot.state === "playing" || snapshot.state === "starting";
    const isActiveSession = snapshot.state !== "idle";
    const isOpen = isActiveSession && this.playerBar.isOpen();
    for (const [view, btn] of this.headerActions.entries()) {
      const isTarget = isActiveSession && (view === this.activePlaybackView || Boolean(snapshot.filePath) && view.file?.path === snapshot.filePath);
      btn.toggleClass("cicero-header-open", isTarget && isOpen);
      btn.toggleClass("cicero-header-playing", isTarget && isPlaying);
      btn.setAttribute("aria-expanded", String(isTarget && isOpen));
      const label = !isTarget ? "Read aloud with Cicero" : isOpen ? "Hide Cicero controls" : isPlaying ? "Show Cicero controls (reading)" : "Show Cicero controls (paused)";
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    }
  }
  stopIfNoteChanged(nextFilePath) {
    const snap = this.controller.getSnapshot();
    if (!snap.filePath || snap.state === "idle") return;
    if (nextFilePath !== snap.filePath) {
      this.stopPlayback();
    }
  }
  stopPlayback() {
    this.controller.stop();
    this.activePlaybackView = null;
    this.highlightBridge.setTargetContainer(null);
    this.lastFollowedSegmentIndex = -1;
    this.playerBar.unmount();
    this.updateHeaderActionStates(this.controller.getSnapshot());
  }
  cycleNarrationChunking() {
    const order = NARRATION_CHUNKING_OPTIONS;
    const next = order[(order.indexOf(this.settings.narrationChunking) + 1) % order.length];
    this.settings.narrationChunking = next;
    this.controller.setChunking(next);
    void this.saveSettings();
    const labels = {
      sentence: "one sentence per utterance",
      group: "up to three sentences per utterance",
      paragraph: "one paragraph per utterance"
    };
    new import_obsidian4.Notice(`Narration: ${labels[next]}. Press play to hear it.`);
  }
  handleSnapshot(snapshot) {
    if (snapshot.state === "error" && this.lastSnapshotState !== "error" && snapshot.errorMessage) {
      new import_obsidian4.Notice(snapshot.errorMessage);
    }
    this.lastSnapshotState = snapshot.state;
    this.playerBar.update(snapshot);
    this.updateHeaderActionStates(snapshot);
    if (snapshot.state === "idle" || snapshot.state === "completed" || snapshot.state === "error" || !snapshot.highlightValid || !snapshot.currentSegment || this.settings.highlightStyle === "off") {
      this.highlightBridge.clearAll();
      return;
    }
    const sentenceRange = {
      from: snapshot.currentSegment.sourceStart,
      to: snapshot.currentSegment.sourceEnd
    };
    const wordRange = this.settings.highlightStyle === "sentence-word" ? snapshot.wordRange : null;
    const shouldFollow = this.settings.followText && !this.userScrolledAway && snapshot.state !== "paused" && snapshot.currentIndex !== this.lastFollowedSegmentIndex;
    if (shouldFollow) {
      this.lastFollowedSegmentIndex = snapshot.currentIndex;
    }
    this.highlightBridge.applyHighlight(
      { sentence: sentenceRange, word: wordRange },
      shouldFollow ? sentenceRange : null
    );
  }
};
