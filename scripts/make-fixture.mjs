import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const vault = new URL('.review/Cicero Test/', root);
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
    '---',
    'title: Cicero Test Note',
    'tags: [test, speech]',
    '---',
    '',
    '# Give your notes a voice',
    '',
    'Cicero reads your notes aloud using **on-device voices**. Select any passage, press play, and listen without accounts or cloud services.',
    '',
    'Links such as [Obsidian](https://obsidian.md) and [[Marcus Tullius|Cicero]] are spoken by their labels rather than raw addresses.',
    '',
    '```ts',
    'const skippedCode = "this block should not be spoken";',
    '```',
    '',
    '%% This Obsidian comment should also be skipped. %%',
    '',
    '| Column A | Column B |',
    '| --- | --- |',
    '| One | Two |',
    '',
    '## Longer passage for auto-follow',
    '',
    'This second section lets you test sentence-by-sentence playback, pause and resume, speed adjustments, and word-level highlighting.',
    '',
    'Try scrolling away while reading to confirm auto-follow pauses cleanly, or type a character into the note to verify that Cicero stops and offers to restart.',
    '',
  ].join('\n'),
);

for (const part of ['manifest.json', 'main.js', 'styles.css']) {
  await copyFile(new URL(part, root), new URL(part, pluginDir));
}

console.log(fileURLToPath(vault));
