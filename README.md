# Cicero

*Give your notes a voice.*

Cicero is an on-device read-aloud plugin for Obsidian. Select text or open a note, press play, and listen using voices already on your device — no accounts, no API keys, and no cloud services.

By WOOD OFFICE.

## Use

- **Read note:** Open the command palette and run **Cicero: Read note**, or click the speaker icon in the ribbon.
- **Read selection:** Highlight text and run **Cicero: Read selection**, or right-click and choose **Read selection with Cicero**.
- **Read from cursor:** Place your cursor anywhere in a note and run **Cicero: Read from cursor**, or right-click and choose **Read from here with Cicero**.
- **Controls:** A quiet player appears at the bottom of the note with **Play / Pause**, **Speed**, and **Stop**. Previous and next sentence are available via commands and hotkeys.

## Voices

Cicero uses the voices installed on your device. For the clearest reading experience on Apple devices, open **System Settings → Accessibility → Spoken Content → System Voice → Manage Voices** (or **Settings → Accessibility → Spoken Content → Voices** on iPhone/iPad) and download a **Premium** or **Enhanced** voice, then click **Refresh voices** in Cicero’s settings. Some installed voices may not be exposed by the operating system.

## Platforms

| Platform | Status | Notes |
|---|---|---|
| macOS (Obsidian Desktop) | Tested | Local Premium/Enhanced voices, word + sentence highlights, pause/resume verified |
| iOS / iPadOS (Obsidian Mobile) | Target (testing) | Mobile-safe player and Web Speech engine; real-device verification in progress |

## Privacy

All synthesis runs on your device. Your notes never leave your device, and Cicero never modifies your notes. No account, telemetry, or remote speech service is used.

## Development

```
npm install
npm run verify
```

To build a disposable test vault:

```
npm run fixture
```

See [TESTING.md](TESTING.md) for the real-device checklist and [FEASIBILITY.md](FEASIBILITY.md) for Phase 0 findings.

## Licence

MIT.

Made by WOOD OFFICE.
