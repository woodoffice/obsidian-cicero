# Cicero contributor notes

- All synthesis must run on-device. Note text never leaves the device. No telemetry, no remote code, no silent network fallback.
- Never modify the user's notes.
- No Node or Electron imports in mobile-compatible code. Set `isDesktopOnly` only from tested facts.
- Use only documented Obsidian and web APIs. Use CodeMirror decorations for editor highlights (no editor DOM hacking).
- Keep styles scoped below `.cicero-` and use Obsidian CSS variables. No `!important`, no `@import`, no remote `url()`.
- Do not use AI terminology in the UI, settings, or copy.
- Keep `NOW.md` and `AGENTS.md` current. Match WOOD OFFICE conventions (`obsidian-visto`, `obsidian-lasso`) and Obsidian developer policies.
- Run `npm run verify` before committing. Do not publish, create public repos, or push tags.
