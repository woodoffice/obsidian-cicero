import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const vault = new URL('.review/Cicero Phase 0/', root);
const pluginDir = new URL('.obsidian/plugins/cicero/', vault);
await mkdir(pluginDir, { recursive: true });

const writeIfMissing = (relPath, data) => writeFile(new URL(relPath, vault), data, { flag: 'wx' }).catch(error => {
  if (error.code !== 'EEXIST') throw error;
});

await writeIfMissing('.obsidian/app.json', '{"livePreview":true,"defaultViewMode":"source"}\n');
await writeIfMissing('.obsidian/core-plugins.json', JSON.stringify(['file-explorer', 'global-search', 'switcher', 'command-palette']));
await writeIfMissing('.obsidian/community-plugins.json', '["cicero"]\n');
await writeIfMissing(
  'Cicero Test Note.md',
  [
    '# Cicero Phase 0 test note',
    '',
    'Open the command palette and run **Cicero: Open diagnostics** (or tap the speaker icon in the ribbon).',
    '',
    'This sample paragraph is here so you can also test reading a selection if desired. Clear speech should pause, resume, and stop cleanly without modifying this file.',
    '',
  ].join('\n'),
);

for (const part of ['manifest.json', 'main.js', 'styles.css']) {
  await copyFile(new URL(part, root), new URL(part, pluginDir));
}

console.log(fileURLToPath(vault));
