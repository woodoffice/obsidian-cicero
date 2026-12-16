# Now

## State
- **Phase:** Phase 1 alpha (`0.1.0`, macOS desktop-first; `isDesktopOnly: true`)
- **Completed:**
  - Phase 0 macOS desktop verification (`FEASIBILITY.md`).
  - Phase 1 alpha implementation:
    - `SpeechEngine` interface + `WebSpeechEngine` (`src/engine/`).
    - Session-ID `PlaybackController` state machine (`src/playback/controller.ts`).
    - Syntax-aware Markdown extractor with exact source-position map (`src/text/markdown-extractor.ts`).
    - `Intl.Segmenter` sentence splitter with fallback & length bounds (`src/text/segmenter.ts`).
    - CodeMirror 6 sentence + word highlight decorations with auto-follow & reduced-motion support (`src/editor/highlight-extension.ts`).
    - Compact bottom player bar with transport, speed, voice, progress (`Sentence N of M`), and mid-read edit banner (`src/ui/player-bar.ts`).
    - Commands, editor context menu, ribbon entry, and minimal Settings tab (`src/main.ts`, `src/settings.ts`).
    - Vitest unit suite (`test/*.test.ts`) and `TESTING.md` real-device checklist.
  - Installed into `.review/Cicero Test/` and `/Users/wyld/Documents/Atlas/.obsidian/plugins/cicero/`.

## Next action
- Run through `TESTING.md` in Atlas on macOS, polish any rough edges from real use, then revisit iPhone/iOS support after the Mac release.
