# Now

## State
- **Phase:** `0.2.0` ready on main, untagged (Engine A only — Web Speech, zero runtime deps, MIT-clean). `0.1.0` tagged and released.
- **Platforms:** macOS verified; `isDesktopOnly: true` until iPhone testing passes (Windows/Android untested, not claimed).
- **Completed:**
  - 0.2.0: Better voices section (Apple guide link on Mac, menu paths per OS, refresh on window focus and on `voiceschanged`), voice dropdown grouped Premium / Enhanced / Other voices, quality inferred only from name suffix (else unknown), strict local voice selection (no remote or cross-language fallback, install message instead), hidden `narrationChunking` setting with a `devTools`-gated comparison command, measurements and `say` verdict in `docs/FEASIBILITY.md` §6, two-minute iPhone/iPad check in `docs/TESTING.md` §0.
  - Refined Settings into three WOOD OFFICE sections (Voice, Reading, Content) with dynamic Language filter, clean voice display names (`Serena — Premium`), single-button Voice preview, expandable Download more voices + compact Refresh, discrete Reading speed (`0.5×–3.0×`), positively framed Content toggles (Headings, Properties, Code, Tables) with safe `skip*` migration, and quiet privacy footer.
  - Refined reading player to WOOD OFFICE top-of-note toolbar (`Play/Pause · Prev · Next · Speed dropdown — N / M · Close`), discrete speeds `0.5×–3.0×` with tabular monospace numerals, click-progress to resume auto-follow, and seamless live-edit reconciliation.
  - Applied Claude peer review fixes: `cancel() → resume()` Chromium workaround, local-only voice filtering, documented CodeMirror `ViewPlugin` replacing `editor.cm`, stop/detach on `file-open` / `active-leaf-change`, accurate `docs/FEASIBILITY.md` figures, and `isDesktopOnly: true`.
  - Engine B (bundled ONNX/WASM) formally dropped for v1 in `docs/FEASIBILITY.md` (18–28 MB WASM, no-remote-code policy, `espeak-ng` GPL-3.0). `SpeechEngine` interface preserved for a possible v1.1 localhost-only engine (off by default).
  - Phase 1 alpha complete: quiet Play/Pause + Speed pill, Test voice in Settings, CodeMirror 6 highlights + auto-follow, syntax-aware Markdown extractor + `Intl.Segmenter` sentence splitter, 19/19 Vitest unit tests passing, `npm run verify` clean.
  - Updated `README.md` with per-platform "Tested on" table and `docs/TESTING.md` with Mac + iPhone checklist.
  - Installed into `.review/Cicero Test/` and the Atlas vault.
  - Release prep: README replaced with final WOOD OFFICE copy and cover (`images/cicero.png`), manifest description set to the directory copy, `checks.yml` added, attest action SHA corrected, docs moved to `docs/`, reading no longer stops when a sidebar or settings pane takes focus. Published to github.com/woodoffice/obsidian-cicero (no tag yet).

## Next action
- Stanley: listening test of narration chunking (Atlas has `devTools` on), then tag `0.2.0`. Run `docs/TESTING.md` §0 on iPhone and iPad; only then set `isDesktopOnly` to false.
