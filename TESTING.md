# Cicero — Real-Device Testing Checklist (macOS)

Run this checklist in Obsidian Desktop on macOS (first in the disposable fixture vault via `npm run fixture`, then in Atlas).

## 1. Entry points & commands
- [ ] **Read note** via command palette starts reading from the first readable sentence and opens the bottom player bar.
- [ ] **Read selection** via command palette reads only the selected range and stops at the end of the selection.
- [ ] **Read from cursor** starts from the sentence containing (or immediately following) the cursor.
- [ ] **Play or pause**, **Stop reading**, **Previous sentence**, **Next sentence** work via command palette and assigned hotkeys.
- [ ] **Editor context menu** shows *Read selection with Cicero* when text is selected, and *Read from here with Cicero* always.
- [ ] **Ribbon icon** reads the current selection if any, otherwise the active note.

## 2. Markdown extraction
- [ ] YAML frontmatter is skipped when **Skip frontmatter** is on.
- [ ] Headings are spoken cleanly without `#`.
- [ ] Wiki-links (`[[Target|Alias]]`, `[[Target]]`) and Markdown links (`[Label](url)`) read only the label/alias, never URLs.
- [ ] Fenced code blocks, inline code, HTML comments, Obsidian `%%` comments, tables, and embeds (`![[...]]`) are skipped when enabled.
- [ ] The note file is never modified during or after reading.

## 3. Player bar & controls
- [ ] Player bar sits cleanly at the bottom of the active note without overlapping the last line when scrolled.
- [ ] Play/Pause toggles cleanly without duplicating audio or skipping sentences.
- [ ] Previous / Next jump immediately and ignore late callbacks from the cancelled sentence.
- [ ] Speed change (`0.75×`–`2.0×`) restarts the current sentence at the new speed and persists to settings.
- [ ] Voice change restarts the current sentence with the new voice and persists to settings.
- [ ] Progress displays `Sentence N of M` (no waveform or fake timeline).
- [ ] Stop clears highlights and hides the player bar.

## 4. Highlights, auto-follow & edits
- [ ] **Sentence and word** highlight style highlights both the active sentence and active word accurately, even across `**bold**` or links.
- [ ] **Sentence only** highlights only the sentence; **Off** shows no highlight.
- [ ] **Follow text** scrolls long notes smoothly to keep the active sentence in view.
- [ ] Scrolling manually with trackpad/mouse pauses auto-follow cleanly (does not fight the user).
- [ ] With macOS *Reduce Motion* enabled, scrolling respects reduced motion.
- [ ] Typing into the note mid-read stops playback immediately and shows the **Note changed while reading — Restart / Dismiss** banner.

## 5. Settings, offline & cleanup
- [ ] **Refresh voices** updates the list and shows a count notice.
- [ ] Turning off Wi-Fi (offline) still speaks cleanly with local Apple Premium/Enhanced voices.
- [ ] Disabling Cicero in *Community plugins* while playing immediately stops speech, removes the player bar, and clears all CodeMirror highlights.
