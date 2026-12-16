# Now

## State
- **Phase:** Phase 1 alpha (`0.1.0`, Engine A only — Web Speech, zero runtime deps, MIT-clean)
- **Platforms:** macOS verified; `isDesktopOnly: true` until iPhone testing passes (Windows/Android untested, not claimed).
- **Completed:**
  - Refined Settings into three WOOD OFFICE sections (Voice, Reading, Content) with dynamic Language filter, clean voice display names (`Serena — Premium`), single-button Voice preview, expandable Download more voices + compact Refresh, discrete Reading speed (`0.5×–3.0×`), positively framed Content toggles (Headings, Properties, Code, Tables) with safe `skip*` migration, and quiet privacy footer.
  - Refined reading player to WOOD OFFICE top-of-note toolbar (`Play/Pause · Prev · Next · Speed dropdown — N / M · Close`), discrete speeds `0.5×–3.0×` with tabular monospace numerals, click-progress to resume auto-follow, and seamless live-edit reconciliation.
  - Applied Claude peer review fixes: `cancel() → resume()` Chromium workaround, local-only voice filtering, documented CodeMirror `ViewPlugin` replacing `editor.cm`, stop/detach on `file-open` / `active-leaf-change`, accurate `FEASIBILITY.md` figures, and `isDesktopOnly: true`.
  - Engine B (bundled ONNX/WASM) formally dropped for v1 in `FEASIBILITY.md` (18–28 MB WASM, no-remote-code policy, `espeak-ng` GPL-3.0). `SpeechEngine` interface preserved for a possible v1.1 localhost-only engine (off by default).
  - Phase 1 alpha complete: quiet Play/Pause + Speed pill, Test voice in Settings, CodeMirror 6 highlights + auto-follow, syntax-aware Markdown extractor + `Intl.Segmenter` sentence splitter, 19/19 Vitest unit tests passing, `npm run verify` clean.
  - Updated `README.md` with per-platform "Tested on" table and `TESTING.md` with Mac + iPhone checklist.
  - Installed into `.review/Cicero Test/` and `/Users/wyld/Documents/Atlas/.obsidian/plugins/cicero/`.

## Next action
- Test `0.1.0` on Mac and iPhone in Atlas using `TESTING.md`, record iPhone results in `FEASIBILITY.md`, and confirm `isDesktopOnly` before cutting a release.
