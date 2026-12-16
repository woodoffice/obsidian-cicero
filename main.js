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
var import_obsidian3 = require("obsidian");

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

// src/engine/types.ts
function classifyVoiceQuality(name, id) {
  const combined = `${name} ${id}`;
  if (/\bpremium\b/i.test(combined)) return "premium";
  if (/\benhanced\b/i.test(combined)) return "enhanced";
  return "standard";
}
var QUALITY_RANK = {
  premium: 0,
  enhanced: 1,
  standard: 2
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
function resolveVoice(voices, preference) {
  if (voices.length === 0) return null;
  if (preference.voiceId) {
    const byId = voices.find((v) => v.id === preference.voiceId);
    if (byId) return byId;
  }
  if (preference.voiceName && preference.voiceLang) {
    const lowerName = preference.voiceName.toLowerCase();
    const lowerLang = preference.voiceLang.toLowerCase();
    const byNameLang = voices.find(
      (v) => v.name.toLowerCase() === lowerName && v.lang.toLowerCase() === lowerLang
    );
    if (byNameLang) return byNameLang;
  }
  if (preference.voiceName) {
    const lowerName = preference.voiceName.toLowerCase();
    const byName = voices.find((v) => v.name.toLowerCase() === lowerName);
    if (byName) return byName;
  }
  if (preference.voiceLang) {
    const sorted2 = sortVoices(voices);
    const exactLang = preference.voiceLang.toLowerCase();
    const baseLang = exactLang.split("-")[0];
    const byExactLang = sorted2.find((v) => v.lang.toLowerCase() === exactLang);
    if (byExactLang) return byExactLang;
    const byBaseLang = sorted2.find((v) => v.lang.toLowerCase().startsWith(`${baseLang}-`) || v.lang.toLowerCase() === baseLang);
    if (byBaseLang) return byBaseLang;
  }
  const sorted = sortVoices(voices);
  const topLocal = sorted.find((v) => v.localService && (v.quality === "premium" || v.quality === "enhanced"));
  if (topLocal) return topLocal;
  const sysDefault = voices.find((v) => v.isDefault);
  if (sysDefault) return sysDefault;
  return sorted[0];
}

// src/engine/web-speech-engine.ts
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
    const updated = this.refreshVoices();
    for (const listener of this.listeners) {
      listener(updated);
    }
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
  refreshVoices() {
    const synth = this.getSynth();
    this.rawVoices = synth ? filterLocalVoices(synth.getVoices()) : [];
    return sortVoices(this.rawVoices.map(toVoiceInfo));
  }
  speak(request, callbacks) {
    const synth = this.getSynth();
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      callbacks.onError("unavailable", "System speech is not available on this device.");
      return;
    }
    synth.cancel();
    synth.resume();
    const utterance = new SpeechSynthesisUtterance(request.text);
    utterance.rate = clampRate(request.rate);
    if (request.voiceId) {
      if (this.rawVoices.length === 0) {
        this.rawVoices = filterLocalVoices(synth.getVoices());
      }
      const match = this.rawVoices.find((v) => v.voiceURI === request.voiceId);
      if (match) {
        utterance.voice = match;
        utterance.lang = match.lang;
      } else if (request.lang) {
        utterance.lang = request.lang;
      }
    } else if (request.lang) {
      utterance.lang = request.lang;
    }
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
    quality: classifyVoiceQuality(voice.name, voice.voiceURI)
  };
}
function clampRate(rate) {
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
  constructor(engine) {
    this.engine = engine;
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
    this.activeVoice = resolveVoice(this.engine.getVoices(), this.voicePreference);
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
    this.activeVoice = resolveVoice(this.engine.getVoices(), this.voicePreference);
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
    const voice = resolveVoice(this.engine.getVoices(), this.voicePreference);
    this.activeVoice = voice;
    this.engine.speak(
      {
        text: segment.text,
        voiceId: voice?.id ?? null,
        lang: voice?.lang,
        rate: this.rate
      },
      {
        onStart: () => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          this.state = "playing";
          this.emit();
        },
        onBoundary: (kind, charIndex, charLength) => {
          if (!this.isCurrent(activeSession, activeToken)) return;
          if (kind !== "word" || !this.extracted) return;
          const length = charLength > 0 ? charLength : this.inferWordLength(segment.text, charIndex);
          if (length <= 0) return;
          const speechStart = segment.speechStart + charIndex;
          const speechEnd = speechStart + length;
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
          if (this.currentIndex + 1 < this.segments.length) {
            this.currentIndex += 1;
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
var import_obsidian2 = require("obsidian");

// src/ui/player-bar.ts
var import_obsidian = require("obsidian");
var SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
var PlayerBar = class {
  callbacks;
  containerEl = null;
  hostContainerEl = null;
  playPauseBtn = null;
  prevBtn = null;
  nextBtn = null;
  speedBtn = null;
  speedLabelEl = null;
  progressEl = null;
  currentRate = 1;
  constructor(callbacks) {
    this.callbacks = callbacks;
  }
  /**
   * Mounts the reading toolbar inside `viewContainerEl`, directly before `viewContentEl`
   * (immediately beneath Obsidian's note header toolbar).
   */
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
    const leftGroup = toolbar.createDiv({ cls: "cicero-toolbar-left" });
    const transportGroup = leftGroup.createDiv({ cls: "cicero-toolbar-group" });
    this.playPauseBtn = this.createIconButton(
      transportGroup,
      "circle-play",
      "Play",
      () => this.callbacks.onTogglePlayPause()
    );
    this.prevBtn = this.createIconButton(
      transportGroup,
      "skip-back",
      "Previous sentence",
      () => this.callbacks.onPrevious()
    );
    this.nextBtn = this.createIconButton(
      transportGroup,
      "skip-forward",
      "Next sentence",
      () => this.callbacks.onNext()
    );
    this.speedBtn = leftGroup.createEl("button", {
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
    (0, import_obsidian.setIcon)(chevronEl, "chevron-down");
    this.speedBtn.addEventListener("click", (event) => {
      event.preventDefault();
      this.openSpeedMenu();
    });
    toolbar.createDiv({ cls: "cicero-toolbar-spacer" });
    const rightGroup = toolbar.createDiv({ cls: "cicero-toolbar-right" });
    this.progressEl = rightGroup.createSpan({
      cls: "cicero-progress",
      attr: { "aria-live": "polite" }
    });
    this.createIconButton(
      rightGroup,
      "x",
      "Close player and stop reading",
      () => this.callbacks.onStop()
    );
  }
  update(snapshot) {
    if (!this.containerEl) return;
    const visible = snapshot.state !== "idle";
    this.containerEl.toggleClass("cicero-hidden", !visible);
    if (!visible) return;
    this.currentRate = snapshot.rate;
    const isPlaying = snapshot.state === "playing" || snapshot.state === "starting";
    if (this.playPauseBtn) {
      this.playPauseBtn.empty();
      (0, import_obsidian.setIcon)(this.playPauseBtn, isPlaying ? "circle-pause" : "circle-play");
      const label = isPlaying ? "Pause" : "Play";
      this.playPauseBtn.setAttribute("aria-label", label);
      this.playPauseBtn.setAttribute("title", label);
    }
    if (this.prevBtn) {
      this.prevBtn.disabled = snapshot.totalSegments === 0 || snapshot.currentIndex <= 0;
    }
    if (this.nextBtn) {
      this.nextBtn.disabled = snapshot.totalSegments === 0 || snapshot.currentIndex + 1 >= snapshot.totalSegments;
    }
    if (this.speedLabelEl) {
      this.speedLabelEl.setText(formatSpeed(snapshot.rate));
    }
    if (this.progressEl) {
      if (snapshot.totalSegments > 0) {
        const current = Math.min(snapshot.currentIndex + 1, snapshot.totalSegments);
        this.progressEl.setText(`${current} / ${snapshot.totalSegments}`);
      } else {
        this.progressEl.setText("");
      }
    }
  }
  unmount() {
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
  openSpeedMenu() {
    if (!this.speedBtn) return;
    const menu = new import_obsidian.Menu();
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
  createIconButton(parent, icon, label, onClick) {
    const btn = parent.createEl("button", {
      cls: "cicero-icon-btn clickable-icon",
      attr: { type: "button", "aria-label": label, title: label }
    });
    (0, import_obsidian.setIcon)(btn, icon);
    btn.addEventListener("click", onClick);
    return btn;
  }
};
function formatSpeed(rate) {
  const rounded = Math.round(rate * 100) / 100;
  if (Number.isInteger(rounded)) return `${rounded.toFixed(1)}\xD7`;
  return `${rounded}\xD7`;
}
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
var DEFAULT_SETTINGS = {
  voiceId: "",
  voiceName: "",
  voiceLang: "",
  speed: 1,
  highlightStyle: "sentence-word",
  followText: true,
  skipCode: true,
  skipFrontmatter: true,
  skipTables: true,
  readHeadings: true
};
function toVoicePreference(settings) {
  return {
    voiceId: settings.voiceId,
    voiceName: settings.voiceName,
    voiceLang: settings.voiceLang
  };
}
function toExtractionOptions(settings, baseOffset = 0) {
  return {
    skipFrontmatter: settings.skipFrontmatter,
    skipCode: settings.skipCode,
    skipTables: settings.skipTables,
    readHeadings: settings.readHeadings,
    baseOffset
  };
}
var DEFAULT_SAMPLE_TEXT = "When the sunlight strikes raindrops in the air, they act as a prism and form a rainbow. People look, but no one ever finds it.";
var VOICE_HINT = "For higher-quality voices on macOS, open System Settings \u2192 Accessibility \u2192 Spoken Content \u2192 System Voice \u2192 Manage Voices and download a Premium or Enhanced voice, then click refresh voices. Some installed voices may not be exposed by the system.";
var CiceroSettingTab = class extends import_obsidian2.PluginSettingTab {
  host;
  sampleText = DEFAULT_SAMPLE_TEXT;
  constructor(app, plugin) {
    super(app, plugin);
    this.host = plugin;
  }
  getSettingDefinitions() {
    return [
      {
        name: "Test voice",
        desc: "Preview the selected voice with a short passage.",
        render: (setting) => this.configureTestVoiceSetting(setting)
      },
      {
        name: "Voice",
        desc: `Choose an on-device voice. Premium and Enhanced voices are listed first. ${VOICE_HINT}`,
        render: (setting) => this.configureVoiceSetting(setting)
      },
      {
        name: "Reading speed",
        desc: "Playback speed multiplier (0.5\xD7 to 3.0\xD7).",
        render: (setting) => this.configureSpeedSetting(setting)
      },
      {
        name: "Highlight style",
        desc: "Highlight the text currently being read.",
        render: (setting) => this.configureHighlightSetting(setting)
      },
      {
        name: "Follow text",
        desc: "Keep the active sentence scrolled into view. Pauses automatically if you scroll away.",
        render: (setting) => this.configureToggleSetting(setting, "followText")
      },
      {
        name: "Skip code blocks",
        desc: "Skip fenced code blocks and inline code when reading.",
        render: (setting) => this.configureToggleSetting(setting, "skipCode")
      },
      {
        name: "Skip frontmatter",
        desc: "Skip YAML properties at the top of a note.",
        render: (setting) => this.configureToggleSetting(setting, "skipFrontmatter")
      },
      {
        name: "Skip tables",
        desc: "Skip markdown tables when reading.",
        render: (setting) => this.configureToggleSetting(setting, "skipTables")
      },
      {
        name: "Read headings",
        desc: "Speak heading text without hash markers.",
        render: (setting) => this.configureToggleSetting(setting, "readHeadings")
      }
    ];
  }
  display() {
    this.renderLegacy();
  }
  renderLegacy() {
    const { containerEl } = this;
    containerEl.empty();
    this.configureTestVoiceSetting(
      new import_obsidian2.Setting(containerEl).setName("Test voice").setDesc("Preview the selected voice with a short passage.")
    );
    this.configureVoiceSetting(
      new import_obsidian2.Setting(containerEl).setName("Voice").setDesc("Choose an on-device voice. Premium and Enhanced voices are listed first.")
    );
    containerEl.createEl("p", {
      cls: "cicero-settings-hint",
      text: VOICE_HINT
    });
    this.configureSpeedSetting(
      new import_obsidian2.Setting(containerEl).setName("Reading speed").setDesc("Playback speed multiplier (0.5\xD7 to 3.0\xD7).")
    );
    this.configureHighlightSetting(
      new import_obsidian2.Setting(containerEl).setName("Highlight style").setDesc("Highlight the text currently being read.")
    );
    this.configureToggleSetting(
      new import_obsidian2.Setting(containerEl).setName("Follow text").setDesc("Keep the active sentence scrolled into view. Pauses automatically if you scroll away."),
      "followText"
    );
    this.configureToggleSetting(
      new import_obsidian2.Setting(containerEl).setName("Skip code blocks").setDesc("Skip fenced code blocks and inline code when reading."),
      "skipCode"
    );
    this.configureToggleSetting(
      new import_obsidian2.Setting(containerEl).setName("Skip frontmatter").setDesc("Skip YAML properties at the top of a note."),
      "skipFrontmatter"
    );
    this.configureToggleSetting(
      new import_obsidian2.Setting(containerEl).setName("Skip tables").setDesc("Skip markdown tables when reading."),
      "skipTables"
    );
    this.configureToggleSetting(
      new import_obsidian2.Setting(containerEl).setName("Read headings").setDesc("Speak heading text without hash markers."),
      "readHeadings"
    );
  }
  configureTestVoiceSetting(setting) {
    setting.addButton((btn) => {
      btn.setButtonText("Play").setCta().onClick(() => {
        this.host.previewVoice(this.sampleText.trim() || DEFAULT_SAMPLE_TEXT);
      });
    });
    setting.addButton((btn) => {
      btn.setButtonText("Stop").onClick(() => {
        this.host.stopPreview();
      });
    });
    const input = setting.descEl.createEl("textarea", {
      cls: "cicero-test-input",
      attr: { rows: "3", "aria-label": "Sample text for voice preview" }
    });
    input.value = this.sampleText;
    input.addEventListener("input", () => {
      this.sampleText = input.value;
    });
  }
  configureVoiceSetting(setting) {
    let dropdownEl = null;
    const populateDropdown = (voices) => {
      if (!dropdownEl) return;
      dropdownEl.empty();
      const resolved = resolveVoice(voices, toVoicePreference(this.host.settings));
      if (voices.length === 0) {
        dropdownEl.createEl("option", { value: "", text: "System default" });
      } else {
        for (const voice of voices) {
          const tier = voice.quality === "standard" ? "" : ` \xB7 ${voice.quality}`;
          dropdownEl.createEl("option", {
            value: voice.id,
            text: `${voice.name} (${voice.lang})${tier}`
          });
        }
      }
      dropdownEl.value = resolved?.id ?? "";
    };
    setting.addDropdown((drop) => {
      dropdownEl = drop.selectEl;
      populateDropdown(this.host.engine.getVoices());
      drop.onChange(async (value) => {
        this.host.applyVoiceChange(value);
        await this.host.saveSettings();
      });
    }).addButton((btn) => {
      btn.setButtonText("Refresh voices").onClick(() => {
        const updated = this.host.refreshVoices();
        populateDropdown(updated);
        new import_obsidian2.Notice(`Found ${updated.length} on-device voices.`);
      });
    });
  }
  configureSpeedSetting(setting) {
    setting.addDropdown((drop) => {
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
    setting.addDropdown((drop) => {
      drop.addOption("sentence-word", "Sentence and word").addOption("sentence", "Sentence only").addOption("off", "Off").setValue(this.host.settings.highlightStyle).onChange(async (value) => {
        this.host.settings.highlightStyle = value;
        await this.host.saveSettings();
      });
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
};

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
var CiceroPlugin = class extends import_obsidian3.Plugin {
  settings = { ...DEFAULT_SETTINGS };
  engine;
  controller;
  playerBar;
  highlightBridge;
  unsubscribeController = null;
  userScrolledAway = false;
  lastFollowedSegmentIndex = -1;
  lastSelectionRange = null;
  async onload() {
    await this.loadSettings();
    this.engine = new WebSpeechEngine();
    this.controller = new PlaybackController(this.engine);
    this.highlightBridge = new EditorHighlightBridge(() => {
      this.userScrolledAway = true;
    });
    this.playerBar = new PlayerBar({
      onTogglePlayPause: () => this.controller.togglePlayPause(),
      onPrevious: () => {
        this.userScrolledAway = false;
        this.controller.previous();
      },
      onNext: () => {
        this.userScrolledAway = false;
        this.controller.next();
      },
      onStop: () => this.stopPlayback(),
      onRateChange: (rate) => {
        this.settings.speed = rate;
        this.applyRateChange(rate);
        void this.saveSettings();
      }
    });
    this.unsubscribeController = this.controller.subscribe((snapshot) => {
      this.handleSnapshot(snapshot);
    });
    this.registerEditorExtension(createCiceroHighlightExtension(this.highlightBridge));
    this.addSettingTab(new CiceroSettingTab(this.app, this));
    this.addRibbonIcon("volume-2", "Read note with Cicero", () => {
      const view = this.app.workspace.getActiveViewOfType(import_obsidian3.MarkdownView);
      if (!view) {
        new import_obsidian3.Notice("Open a note to read aloud.");
        return;
      }
      if (view.editor.somethingSelected()) {
        this.readSelection(view);
      } else {
        this.readNote(view);
      }
    });
    this.addCommand({
      id: "read-selection",
      name: "Read selection",
      editorCheckCallback: (checking, _editor, ctx) => {
        const view = ctx instanceof import_obsidian3.MarkdownView ? ctx : this.app.workspace.getActiveViewOfType(import_obsidian3.MarkdownView);
        if (!view || !view.editor.somethingSelected()) return false;
        if (!checking) this.readSelection(view);
        return true;
      }
    });
    this.addCommand({
      id: "read-note",
      name: "Read note",
      editorCheckCallback: (checking, _editor, ctx) => {
        const view = ctx instanceof import_obsidian3.MarkdownView ? ctx : this.app.workspace.getActiveViewOfType(import_obsidian3.MarkdownView);
        if (!view) return false;
        if (!checking) this.readNote(view);
        return true;
      }
    });
    this.addCommand({
      id: "read-from-cursor",
      name: "Read from cursor",
      editorCheckCallback: (checking, _editor, ctx) => {
        const view = ctx instanceof import_obsidian3.MarkdownView ? ctx : this.app.workspace.getActiveViewOfType(import_obsidian3.MarkdownView);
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
          const view = this.app.workspace.getActiveViewOfType(import_obsidian3.MarkdownView);
          if (!view) {
            new import_obsidian3.Notice("Open a note to read aloud.");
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
      id: "next-sentence",
      name: "Next sentence",
      callback: () => {
        this.userScrolledAway = false;
        this.controller.next();
      }
    });
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, info) => {
        const view = info instanceof import_obsidian3.MarkdownView ? info : this.app.workspace.getActiveViewOfType(import_obsidian3.MarkdownView);
        if (!view) return;
        if (editor.somethingSelected()) {
          menu.addItem((item) => {
            item.setTitle("Read selection with Cicero").setIcon("volume-2").onClick(() => this.readSelection(view));
          });
        }
        menu.addItem((item) => {
          item.setTitle("Read from here with Cicero").setIcon("volume-2").onClick(() => this.readFromCursor(view));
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
        let skipFrontmatter = this.settings.skipFrontmatter;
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
        const filePath = view instanceof import_obsidian3.MarkdownView ? view.file?.path ?? null : null;
        this.stopIfNoteChanged(filePath);
      })
    );
  }
  onunload() {
    this.highlightBridge?.dispose();
    this.playerBar?.unmount();
    this.unsubscribeController?.();
    this.controller?.dispose();
    this.engine?.dispose();
  }
  async loadSettings() {
    const saved = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved);
  }
  async saveSettings() {
    await this.saveData(this.settings);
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
  previewVoice(sampleText) {
    this.controller.stop();
    const voice = resolveVoice(this.engine.getVoices(), toVoicePreference(this.settings));
    this.engine.speak(
      {
        text: sampleText,
        voiceId: voice?.id ?? null,
        lang: voice?.lang,
        rate: this.settings.speed
      },
      {
        onStart: () => void 0,
        onBoundary: () => void 0,
        onPause: () => void 0,
        onResume: () => void 0,
        onEnd: () => void 0,
        onError: () => void 0
      }
    );
  }
  stopPreview() {
    this.engine.stop();
  }
  readSelection(view) {
    const editor = view.editor;
    const fromOffset = editor.posToOffset(editor.getCursor("from"));
    const toOffset = editor.posToOffset(editor.getCursor("to"));
    if (toOffset <= fromOffset) {
      new import_obsidian3.Notice("Select some text to read aloud.");
      return;
    }
    const fullText = editor.getValue();
    const selectedText = fullText.slice(fromOffset, toOffset);
    const options = toExtractionOptions(this.settings, fromOffset);
    if (fromOffset > 0) options.skipFrontmatter = false;
    const extracted = extractSpeechFromMarkdown(selectedText, options);
    const segments = segmentSpeech(extracted, { locale: this.settings.voiceLang || void 0 });
    if (segments.length === 0) {
      new import_obsidian3.Notice("No readable text found in selection.");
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
      new import_obsidian3.Notice("No readable text found in this note.");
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
      new import_obsidian3.Notice("No readable text found in this note.");
      return;
    }
    this.lastSelectionRange = null;
    const startIndex = segments.findIndex((seg) => seg.sourceEnd > cursorOffset);
    this.startInView(view, "cursor", extracted, segments, startIndex === -1 ? 0 : startIndex);
  }
  startInView(view, origin, extracted, segments, startIndex) {
    const filePath = view.file?.path ?? "";
    this.userScrolledAway = false;
    this.lastFollowedSegmentIndex = -1;
    this.highlightBridge.setTargetContainer(view.containerEl);
    this.playerBar.mount(view.containerEl, view.contentEl);
    this.controller.startSession({
      filePath,
      origin,
      extracted,
      segments,
      startIndex,
      rate: this.settings.speed,
      voicePreference: toVoicePreference(this.settings)
    });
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
    this.highlightBridge.setTargetContainer(null);
    this.lastFollowedSegmentIndex = -1;
    this.playerBar.unmount();
  }
  handleSnapshot(snapshot) {
    this.playerBar.update(snapshot);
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
