# Cicero — Phase 0 Feasibility

> **Status:** macOS desktop tested (2026-12-16). iOS (iPhone) and macOS background/lock/offline checks remain **Unverified**.

---

## 1. Two-minute real-device test script (Mac & iPhone)

Install the Phase 0 diagnostic build (`main.js`, `manifest.json`, `styles.css`) into `.obsidian/plugins/cicero/`, enable **Cicero**, then run these steps on **Mac** and again on **iPhone**:

1. **Open diagnostics:** Run **Cicero: Open diagnostics** from the command palette (or tap the speaker icon in the ribbon).
2. **Check voices (15s):** Note the `Initial getVoices() count`, `voiceschanged` count, and whether any downloaded **Enhanced** or **Premium** Apple voices appear in the dropdown. If zero appear at first, tap **Refresh voices**.
3. **Short playback + pause/resume (20s):** Pick a local voice (ideally an Enhanced/Premium voice if listed, otherwise default). Tap **Speak short**, then mid-sentence tap **Pause**, wait 3 seconds, tap **Resume**, and let it finish. Confirm whether audio actually pauses, resumes cleanly, and whether `boundary` events appear in the log.
4. **Cancel check (10s):** Tap **Speak short**, then immediately tap **Cancel**. Confirm audio stops right away.
5. **Long utterance cutoff check (65s):** Tap **Speak long (~65s)** and let it run without touching it. Note whether it reads all the way to *"End of passage"* and fires `event: end`, or silently cuts off around ~15s.
6. **App switch & screen lock (15s):** Start **Speak long (~65s)**, switch to another app for 5 seconds, return, then lock the screen for 5 seconds and unlock. Note whether audio kept playing, paused, or stopped. (The log records `visibilitychange` automatically.)
7. **Offline check (10s):** Turn on Airplane Mode / disconnect Wi-Fi, tap **Speak short**, and confirm the chosen voice still speaks offline.
8. **Copy report:** Tap **Copy report** and paste the output back (one for Mac, one for iPhone) along with a 1-line note on what you actually heard for steps 3–7.

---

## 2. Engine A: System voices via Web Speech (`window.speechSynthesis`)

### Pre-test research & known platform quirks
- **Async voice loading (`voiceschanged`):** In Chromium/Electron (see [Electron issue #22844](https://github.com/electron/electron/issues/22844)) and WebKit, `speechSynthesis.getVoices()` frequently returns `[]` synchronously on first call until `voiceschanged` fires. Cicero must subscribe to `voiceschanged` and provide a manual refresh button.
- **Enhanced / Premium Apple voices:** macOS and iOS allow users to download higher-quality voices in *System Settings / Settings → Accessibility → Spoken Content*. However, both Electron/Chromium on macOS and WKWebView/WebKit on iOS have a history of hiding some downloaded Enhanced/Premium voices or exposing only compact/default voices to `speechSynthesis.getVoices()` (see [WebKit Bug 290497](https://bugs.webkit.org/show_bug.cgi?id=290497), [Electron issue #22844](https://github.com/electron/electron/issues/22844)). **Must be verified directly on your Mac and iPhone.**
- **Long-utterance cutoffs:** Chromium-based runtimes (including Electron) are known to stall or drop long single utterances (~15 seconds) if not chunked. Phase 1 will segment by sentence via `Intl.Segmenter` regardless of Phase 0 results, so each utterance stays short.
- **Pause/resume & boundary events:** `speechSynthesis.pause()` / `resume()` and `utterance.onboundary` (`word` / `sentence`) vary significantly between Electron (macOS) and WKWebView (iOS). On iOS, `onboundary` may fire per word, per sentence, or not at all depending on the voice; `pause()` can behave inconsistently with certain voices.

### Measured results (from Phase 0 diagnostic reports)

| Check | macOS (Obsidian Desktop) | iOS (Obsidian Mobile) |
|---|---|---|
| `speechSynthesis` available | **Verified: yes** (`SpeechSynthesisUtterance`: yes) | *Unverified* |
| `getVoices()` sync count / `voiceschanged` required | **Verified: 185 sync**, `voiceschanged` fired 0 times | *Unverified* |
| Total voices / `localService: true` count | **Verified: 185 / 185 local** | *Unverified* |
| Downloaded Enhanced / Premium Apple voices visible | **Verified: yes (5 visible)** — Ava (Premium), Daniel (Enhanced), Jamie (Premium), Serena (Premium), Zoe (Premium) | *Unverified* |
| `pause()` / `resume()` reliable | **Verified: yes** (`onpause` +4ms, `onresume` +7ms; `synth.paused` updates asynchronously) | *Unverified* |
| `cancel()` immediate & clean | **Verified: yes** (fires `onerror: interrupted` +2ms after `cancel()`) | *Unverified* |
| Long utterance (~65s) completes without cutoff | **Partially verified:** ran cleanly past 18.9s (cancelled manually; no 15s cutoff); full 65s completion *Unverified* | *Unverified* |
| `onboundary` precision (`word` / `sentence` / none) | **Verified: word-level accurate** (`word=18`, `sentence=0` on 18-word short test; exact `charIndex` & `charLength`) | *Unverified* |
| App switch behaviour | *Unverified* | *Unverified* |
| Screen lock behaviour | *Unverified* | *Unverified* |
| Offline (Airplane Mode / no Wi-Fi) | *Unverified* | *Unverified* |

**Audio quality note (from user test on macOS):** Apple **Premium** voices are the lowest acceptable quality bar (compact voices are below acceptable quality unless a user needs a language without a Premium voice).

### Obsidian WebView capability probe (Engine B readiness)

| Capability | macOS (Obsidian Desktop) | iOS (Obsidian Mobile) |
|---|---|---|
| `Intl.Segmenter` | **Verified: yes** | *Unverified* |
| `WebAssembly` / `AudioContext` | **Verified: yes / yes** | *Unverified* |
| `SharedArrayBuffer` / `crossOriginIsolated` | **Verified: yes / false** | *Unverified* |
| `WebGPU` (`navigator.gpu` / `requestAdapter`) | **Verified: present / available** | *Unverified* |
| `hardwareConcurrency` | **Verified: 16** | *Unverified* |

---

## 3. Engine B: Optional local neural voice (`onnxruntime-web`)

Evaluated candidates: **Kokoro-82M (quantized ONNX)** and **Piper (ONNX)** running via `onnxruntime-web` (WASM, or WebGPU if available), where weights would be downloaded once on explicit user action from a pinned URL with SHA-256 verification and cached locally.

### Candidate comparison

| Dimension | Kokoro-82M (`onnx-community/Kokoro-82M-ONNX`) | Piper (`rhasspy/piper` / `OHF-Voice/piper1-gpl`) |
|---|---|---|
| **Model size** | `q8` ~93 MB; `q8f16` ~86 MB; `fp16` ~163 MB; `fp32` ~326 MB ([Hugging Face ONNX builds](https://huggingface.co/onnx-community/Kokoro-82M-ONNX)) | ~10–75 MB per voice depending on quality tier (low/medium/high) |
| **Runtime overhead** | `onnxruntime-web` WebGPU WASM **29.5 MB** (WASM-only **14.8 MB**) + JS wrapper | `onnxruntime-web` WASM (**14.8 MB**) + compiled phonemizer WASM |
| **Code & runtime licence** | `onnxruntime-web`: MIT; `kokoro-js`: **Apache-2.0** (GPL-3.0 issue is **eSpeak NG** inside `phonemizer`) | Original `rhasspy/piper`: MIT, but active `OHF-Voice/piper1-gpl` and **eSpeak NG** phonemizer are **GPL-3.0** |
| **Weights licence** | **Apache-2.0** ([hexgrad/Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)) | Varies by voice dataset (commonly MIT or CC-BY; must verify per voice) |
| **Memory footprint (browser/WASM)** | ~300–600 MB RAM active spike for `q8` (model + linear WASM heap + tensors) | ~100–300 MB RAM depending on voice & WASM heap |
| **First-audio latency (desktop)** | *Unverified in Obsidian* (typically ~0.3–1.5s per sentence on Apple Silicon with WebGPU/multi-threaded WASM; much slower single-threaded) | *Unverified in Obsidian* (typically <0.5s on desktop CPU) |
| **Real-time factor (desktop)** | *Unverified in Obsidian* (RTF < 1.0 achievable on Apple Silicon with WebGPU or multi-threaded WASM) | *Unverified in Obsidian* (RTF < 0.3 on desktop CPU) |
| **Real-time factor & latency (iPhone)** | *Unverified in Obsidian* (expected poor or OOM without WebGPU + `SharedArrayBuffer`) | *Unverified in Obsidian* (high OOM / single-thread risk in WKWebView) |
| **Licence fit for MIT plugin** | **Good** (Apache-2.0 weights + MIT runtime, provided phonemizer avoids GPL) | **Risky / Poor** (eSpeak-ng dependency is GPL-3.0, incompatible with bundling into an MIT plugin) |

### Key Obsidian WebView & distribution constraints for Engine B
1. **Obsidian 3-file release & no-remote-code policy (blocker for bundled ONNX):** Obsidian community plugins only distribute `main.js`, `manifest.json`, and `styles.css`. `onnxruntime-web` WebGPU requires `ort-wasm-simd-threaded.jsep.wasm` (**29.5 MB** uncompressed; WASM-only is **14.8 MB**). Downloading that `.wasm` binary at runtime violates Obsidian's **no remote code** policy; base64-inlining it into `main.js` produces a ~40 MB plugin bundle, violating *"no big runtime deps"* and risking community review rejection.
2. **Phonemizer licence:** While `kokoro-js` itself is **Apache-2.0**, it depends on `phonemizer`, which embeds **eSpeak NG** WASM under **GPL-3.0** (plus `@huggingface/transformers`), conflicting with a clean MIT-licensed plugin unless replaced with a custom MIT English G2P phonemizer.
3. **No cross-origin isolation (`SharedArrayBuffer`):** Multi-threaded `onnxruntime-web` WASM requires `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. While macOS Desktop confirmed `WebGPU: available`, iOS WKWebView lacks cross-origin isolation and falls back to slow single-threaded WASM.
4. **iOS WKWebView memory ceiling:** iOS aggressively terminates WKWebView content processes that climb toward ~1 GB total RAM. Loading an ~86–93 MB quantized ONNX model plus WASM linear memory (~300–600 MB spike) risks crashing Obsidian on iPhone.
5. **Storage & sync hazard:** Caching ~90 MB of weights inside `.obsidian/plugins/cicero/` will be synced across devices if the user syncs plugin folders via Obsidian Sync or iCloud unless stored outside synced paths.

### Engine B verdict (final for v1)
**Dropped for v1.** Bundling `onnxruntime-web` + Kokoro-82M or Piper is not viable for an MIT-licensed Obsidian Community Plugin because:
1. **WASM size:** `onnxruntime-web` WebGPU WASM is **29.5 MB** (WASM-only **14.8 MB**), breaking our small-bundle / zero-runtime-dep constraint.
2. **No-remote-code policy:** Downloading `.wasm` execution binaries at runtime from a CDN or GitHub violates Obsidian’s developer policies and our own hard rules.
3. **Licence conflict:** `eSpeak NG` inside `phonemizer` (used by `kokoro-js`) and Piper carry **GPL-3.0** dependencies incompatible with a clean MIT plugin bundle.
4. **iOS memory ceiling:** WKWebView memory limits make 86–93 MB ONNX models + WASM linear memory unstable on iPhone.

**Possible v1.1 add-on (out of scope for v1):** Because Cicero keeps the `SpeechEngine` interface clean, an optional **localhost-only** engine (`127.0.0.1` / `localhost`, off by default) can be added in v1.1 for users who run a local speech server on their own machine—without adding runtime dependencies or bloating `main.js`.

---

## 4. Highlight precision, background/lock limits, and offline behaviour

- **Highlight precision:** Sentence-level highlighting is guaranteed by our Phase 1 `Intl.Segmenter` sentence queue (we know the exact source range of each queued sentence). Word-level highlighting requires reliable `utterance.onboundary` (`name === 'word'`) with accurate `charIndex` / `charLength`; we will enable word highlighting **only** if Phase 0 confirms it works cleanly (and behind a toggle).
- **Background & screen lock:** *Unverified.* Expected: macOS Electron continues speaking on app switch; iOS WKWebView typically suspends Web Speech when backgrounded or when the screen locks (lock-screen controls are out of scope for Phase 1).
- **Offline:** *Unverified.* Local system voices (`localService: true`) should work completely offline; non-local voices will fail or stall offline and should be clearly marked or deprioritised.

---

## 5. Provisional recommendation & risks

### Final v1 architecture
- **Engine A only (system voices via Web Speech)** behind the `SpeechEngine` interface, with zero runtime dependencies, `main.js` at **~60 KB unminified**, and MIT-clean code.
- **Platforms:** macOS (verified) and iOS/iPadOS (target). `isDesktopOnly` stays `true` until iPhone testing passes. Windows and Android are untested and not claimed.
- **Future v1.1 hook:** Keep `SpeechEngine` clean so an optional localhost-only engine (off by default) can be added later without changing the player, queue, or highlights.

### Key risks
1. **Apple Enhanced/Premium voices hidden from Web Speech:** If macOS or iOS hides downloaded Enhanced voices, default compact voices may sound robotic. Mitigation: document Accessibility voice setup honestly in Settings (noting OS/WebView limits) and keep `SpeechEngine` ready for an optional v1.1 localhost-only engine.
2. **Broken `pause()` / `resume()` on iOS or Electron:** If `speechSynthesis.pause()` is unreliable on either platform, Phase 1 can implement pause cleanly at the **sentence-queue level** (cancel current utterance on pause, restart current sentence on resume) as a fallback.
3. **Stale callbacks after `cancel()`:** Web Speech frequently fires `onerror("interrupted")` or `onend` asynchronously after `cancel()`. Mitigation: strict session-ID tracking in the Phase 1 state machine.
4. **Minimum Obsidian version:** Recommend **`1.5.0`** (ships Electron / Chromium and iOS WebKit with `Intl.Segmenter`, CodeMirror 6, and modern CSS safe-area variables; we can raise to `1.6.0+` if needed during Phase 1).

---

## 6. 0.2.0 findings (macOS 27.0, Obsidian desktop, 16 December 2026)

### Voice catalogue: Web Speech vs `say`
- `speechSynthesis.getVoices()` in Obsidian returns 185 voices, all `localService: true`. Enhanced or Premium by name: **Jamie (Premium)** and **Serena (Premium)** (en-GB), **Ava (Premium)** and **Zoe (Premium)** (en-US), **Daniel (Enhanced)** (en-GB). Swedish: **Alva** only (no Enhanced or Premium installed on this Mac).
- `say -v '?'` lists 196 entries. The extra entries are not better voices: they are duplicate names for super-compact variants of Alva, Daniel and Samantha (`com.apple.voice.super-compact.*`, lower quality) and two Personal Voice entries. Siri voices (`com.apple.siri.natural.*`) are visible to AVFoundation but not to `say` or Web Speech, and are out of scope.
- Every Enhanced or Premium voice `say` can use is already available through Web Speech. A `say` engine would add no voice, so there is no audio to compare. **Verdict: do not build a `say` engine.** It would also lose word-boundary events, complicate pause and highlighting, and need child-process code and README disclosure.
- Downloaded voices appear in Web Speech without being set as the system voice. Obsidian does not open `x-apple.systempreferences:` links from plugin code (`window.open` and anchors both tested), so Settings links Apple's guide and shows the menu path instead.

### Voice selection (privacy)
- The engine refuses to speak unless the request names a verified local voice. It never leaves `utterance.voice` unset, so the platform can never pick a remote voice.
- A saved voice falls back only to another voice in the same dialect. Without a saved voice, Cicero uses the app locale (dialect, then language), then the system default voice. Otherwise it shows install instructions.
- Offline reading: not yet tested with networking disabled (all voices report `localService: true`). On the checklist.

### Narration chunking (one sentence vs groups vs paragraph)
Measured in Obsidian with the same 4-sentence passage, rate 1.0:

| Voice | Mode | Utterances | Word events | Total |
|---|---|---|---|---|
| Jamie (Premium) | sentence | 4 | 35/35 | 12.32 s |
| | up to 3 sentences | 2 | 35/35 | 12.03 s |
| | paragraph | 1 | 35/35 | 11.95 s |
| Daniel (Enhanced) | sentence | 4 | 35/35 | 13.24 s |
| | up to 3 sentences | 2 | 35/35 | 12.59 s |
| | paragraph | 1 | 35/35 | 12.54 s |

- Event gaps between utterances are 1–2 ms. Sentence-per-utterance adds about 0.1–0.25 s of silence per sentence join, and each sentence starts with fresh intonation. Whether that sounds less natural is a listening call.
- Word boundaries fired for every word in every mode, so grouped utterances keep accurate word and sentence highlighting: the sentence highlight follows the spoken word.
- A single 1,387-character utterance (73 s, Jamie) finished with all 247 word events. No cutoff.
- Grouped modes keep previous, next, repeat, speed changes and reading position sentence-based: they restart from the current sentence. Groups never cross a paragraph, heading or list item, and are capped at 600 (group) and 1,500 (paragraph) characters.
- Risk: a voice that fires no word events would keep the sentence highlight on the first sentence of a group.
- **Default stays one sentence per utterance** until a listening test says otherwise. To compare, set `"devTools": true` in the plugin's `data.json`, reload, and run **Cicero: Developer: cycle narration chunking**.

### Local voices (Kokoro on localhost), added after listening
- Stanley preferred Kokoro voices to Apple Premium voices in a side-by-side listen. Built as an optional, desktop-only engine, off by default (`tools/local-voices`).
- Privacy: Cicero accepts only loopback `http` addresses; the service binds `127.0.0.1`, checks the `Host` header, refuses browser origins other than Obsidian, and never logs text.
- Measured on M4 Max: generation 8–10× faster than real time; first sentence starts in ~1.4 s; with the next two utterances prepared ahead, gaps between sentences are 30–60 ms.
- No word boundaries, so highlighting is by sentence. Pause, resume, speed (via `playbackRate`), previous, next and repeat work as with Apple voices.
