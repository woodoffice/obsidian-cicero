# Cicero — Real-Device Testing Checklist (Mac & iPhone)

Run this checklist on **macOS** (first in the disposable fixture vault via `npm run fixture`, then in Atlas) and on **iPhone / iPadOS** (via synced Atlas vault).

## 0. Two-minute iPhone and iPad check (0.2.0)

Obsidian mobile will not load a desktop-only plugin. For this test only, set `"isDesktopOnly": false` in the **installed** `.obsidian/plugins/cicero/manifest.json` of the synced test vault (not in the repository). Use a short note with three paragraphs. Do it on iPhone, then iPad.

1. **Voices (30 s).** In Settings → Accessibility → Read & Speak → Voices (Spoken Content on 18 and earlier), download one Enhanced or Premium English voice. In Cicero settings, tap **Refresh voices**. Does it appear under **Premium** or **Enhanced**? If not, restart Obsidian and check again. Note which British, American and Swedish voices are listed.
2. **Preview (10 s).** Play the voice preview. Does it use the chosen voice?
3. **Playback (30 s).** Read the note. Pause mid-sentence, wait 3 seconds, resume. Tap next, previous and repeat. Change speed while playing.
4. **Highlighting (15 s).** Does the sentence highlight follow? Does the word highlight follow, or only the sentence?
5. **Offline (20 s).** Turn on Airplane Mode, read the note again. Does it speak with the same voice?
6. **Missing voice (15 s).** Pick a language whose voices you then delete, or remove the selected voice. Read: Cicero should show the install message and stay silent, never switch language.

Send back: device and OS version, the voice list from step 1, and yes or no for steps 2–6. `isDesktopOnly` changes to false only after both devices pass.

## 1. Entry points & commands (Mac & iPhone)
- [ ] **Read note** via command palette starts reading from the first readable sentence and shows the reading toolbar at the top of the note.
- [ ] **Read selection** reads only the selected range and stops cleanly at the end of the selection.
- [ ] **Read from cursor** starts from the sentence containing (or following) the cursor.
- [ ] **Play or pause**, **Stop reading**, **Previous sentence**, **Next sentence** work via command palette and hotkeys (Mac).
- [ ] **Editor context menu** shows *Read selection with Cicero* when text is selected, and *Read from here with Cicero* always.
- [ ] **Note toolbar icon** and **ribbon icon** read the current selection if any, otherwise the active note.

## 2. Markdown extraction (Mac & iPhone)
- [ ] Properties (YAML frontmatter) are skipped when **Content → Properties** is off.
- [ ] Headings are spoken cleanly without `#`.
- [ ] Wiki-links (`[[Target|Alias]]`, `[[Target]]`) and Markdown links (`[Label](url)`) read only the label/alias, never URLs.
- [ ] Fenced code blocks, inline code, HTML comments, Obsidian `%%` comments, tables, and embeds (`![[...]]`) are skipped when enabled.
- [ ] The note file is never modified during or after reading.

## 3. Reading toolbar & Settings (Mac & iPhone)
- [ ] Reading toolbar sits directly beneath Obsidian's note header (full width, `~38px` desktop / `44px` touch targets on mobile), inheriting the note background with a subtle bottom hairline and no shadow.
- [ ] Composition from left to right: **Previous sentence · Repeat sentence · Play/Pause · Next sentence · Speed dropdown · Highlight toggle** — flexible space — **Sentence progress (`12 / 48`) · Close (`×`)**.
- [ ] Speed dropdown offers `0.5×`, `0.75×`, `1.0×`, `1.25×`, `1.5×`, `2.0×`, `2.5×`, `3.0×` in tabular monospace without shifting toolbar width; changing speed while paused does not resume playback; changing speed while playing restarts only the current sentence.
- [ ] **Voice preview** in Settings plays and stops the sample passage cleanly.
- [ ] **Refresh voices** updates the voice dropdown and shows a count notice. Voices downloaded while Obsidian is open also appear on returning to Obsidian.
- [ ] Voice dropdown groups **Premium**, **Enhanced** and **Other voices**.
- [ ] Closing with **×** stops speech, clears highlights, and removes the toolbar.

## 4. Highlights, auto-follow & live edit reconciliation (Mac & iPhone)
- [ ] **Sentence and word** highlights both sentence and word on Mac; check whether word boundary highlights also appear on iPhone (if not, sentence highlight should still work cleanly).
- [ ] **Sentence only** highlights only the sentence; **Off** shows no highlight.
- [ ] Highlight is preserved when paused and cleared when stopped.
- [ ] **Follow text** scrolls long notes to keep the active sentence in view, and pauses automatically if you manually scroll away.
- [ ] With *Reduce Motion* enabled, scrolling respects reduced motion.
- [ ] Editing text *elsewhere* in the note continues reading seamlessly with updated highlight offsets.
- [ ] Editing the *currently spoken sentence* pauses gracefully and clears invalid highlights; pressing Play resumes cleanly from the nearest valid sentence.

## 5. Platform edge checks (especially iPhone)
- [ ] **Voices on iPhone:** Note whether downloaded Apple Enhanced/Premium voices appear in Settings.
- [ ] **Pause / Resume on iPhone:** Confirm whether pause/resume works reliably mid-sentence.
- [ ] **App switch & screen lock:** Note whether playback continues, pauses, or stops cleanly when switching apps or locking the screen.
- [ ] **Offline (Wi-Fi off / Airplane Mode):** Confirm local voices still speak completely offline.
- [ ] **Unload cleanup:** Disabling Cicero in *Community plugins* while playing immediately stops speech, removes the toolbar, and clears all CodeMirror highlights.
