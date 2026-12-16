# Cicero — Real-Device Testing Checklist (Mac & iPhone)

Run this checklist on **macOS** (first in the disposable fixture vault via `npm run fixture`, then in Atlas) and on **iPhone / iPadOS** (via synced Atlas vault).

## 1. Entry points & commands (Mac & iPhone)
- [ ] **Read note** via command palette starts reading from the first readable sentence and shows the bottom player pill.
- [ ] **Read selection** reads only the selected range and stops cleanly at the end of the selection.
- [ ] **Read from cursor** starts from the sentence containing (or following) the cursor.
- [ ] **Play or pause**, **Stop reading**, **Previous sentence**, **Next sentence** work via command palette and hotkeys (Mac).
- [ ] **Editor context menu** shows *Read selection with Cicero* when text is selected, and *Read from here with Cicero* always.
- [ ] **Ribbon icon** (Mac sidebar / iPhone mobile drawer) reads the current selection if any, otherwise the active note.

## 2. Markdown extraction (Mac & iPhone)
- [ ] YAML frontmatter is skipped when **Skip frontmatter** is on.
- [ ] Headings are spoken cleanly without `#`.
- [ ] Wiki-links (`[[Target|Alias]]`, `[[Target]]`) and Markdown links (`[Label](url)`) read only the label/alias, never URLs.
- [ ] Fenced code blocks, inline code, HTML comments, Obsidian `%%` comments, tables, and embeds (`![[...]]`) are skipped when enabled.
- [ ] The note file is never modified during or after reading.

## 3. Quiet player pill & Settings (Mac & iPhone)
- [ ] Player pill sits quietly at the bottom-right with only **Play/Pause**, **Speed**, and **×** (safe-area clear above the home indicator on iPhone).
- [ ] Clicking/tapping the speed label opens the compact slider (`0.5×`–`2.0×`), restarts the current sentence at the new speed, and persists to Settings.
- [ ] **Test voice** in Settings plays and stops the sample passage cleanly.
- [ ] **Refresh voices** updates the voice dropdown and shows a count notice.
- [ ] Closing with **×** stops speech, clears highlights, and hides the pill.

## 4. Highlights, auto-follow & mid-read edits (Mac & iPhone)
- [ ] **Sentence and word** highlights both sentence and word on Mac; check whether word boundary highlights also appear on iPhone (if not, sentence highlight should still work cleanly).
- [ ] **Sentence only** highlights only the sentence; **Off** shows no highlight.
- [ ] **Follow text** scrolls long notes to keep the active sentence in view, and pauses automatically if you manually scroll away.
- [ ] With *Reduce Motion* enabled, scrolling respects reduced motion.
- [ ] Typing into the note mid-read stops playback immediately and shows **Note edited · Restart · ×** in the pill.

## 5. Platform edge checks (especially iPhone)
- [ ] **Voices on iPhone:** Note whether downloaded Apple Enhanced/Premium voices appear in Settings.
- [ ] **Pause / Resume on iPhone:** Confirm whether pause/resume works reliably mid-sentence.
- [ ] **App switch & screen lock:** Note whether playback continues, pauses, or stops cleanly when switching apps or locking the screen.
- [ ] **Offline (Wi-Fi off / Airplane Mode):** Confirm local voices still speak completely offline.
- [ ] **Unload cleanup:** Disabling Cicero in *Community plugins* while playing immediately stops speech, removes the pill, and clears all CodeMirror highlights.
