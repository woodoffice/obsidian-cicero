# Cicero

*Give your notes a voice.*

Cicero is an on-device read-aloud plugin for Obsidian. Select text or open a note, press play, and listen using voices already on your Mac — no accounts, no API keys, and no cloud services.

By WOOD OFFICE.

## Use

- **Read note:** Open the command palette and run **Cicero: Read note**, or click the speaker icon in the ribbon.
- **Read selection:** Highlight text and run **Cicero: Read selection**, or right-click and choose **Read selection with Cicero**.
- **Read from cursor:** Place your cursor anywhere in a note and run **Cicero: Read from cursor**, or right-click and choose **Read from here with Cicero**.
- **Controls:** Use the compact player at the bottom of the note — or assign hotkeys to **Play or pause**, **Stop reading**, **Previous sentence**, and **Next sentence**.

## Voices

Cicero uses the voices installed on your device. For the clearest reading experience on macOS, open **System Settings → Accessibility → Spoken Content → System Voice → Manage Voices** and download a **Premium** or **Enhanced** voice, then click **Refresh voices** in Cicero’s settings.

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

See [TESTING.md](TESTING.md) for the macOS verification checklist and [FEASIBILITY.md](FEASIBILITY.md) for Phase 0 findings.

## Licence

MIT.

Made by WOOD OFFICE.
