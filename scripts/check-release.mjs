import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const path = name => new URL(`../${name}`, import.meta.url);
const read = name => readFile(path(name), 'utf8');
const readJSON = async name => JSON.parse(await read(name));
const [manifest, pkg, lock, versions] = await Promise.all([
  'manifest.json',
  'package.json',
  'package-lock.json',
  'versions.json',
].map(readJSON));

assert.equal(manifest.id, 'cicero');
assert.equal(manifest.name, 'Cicero');
assert.equal(manifest.author, 'WOOD OFFICE');
assert.equal(manifest.authorUrl, 'https://woodoffice.co');
assert.equal(typeof manifest.isDesktopOnly, 'boolean');
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.name, pkg.name);
assert.equal(lock.packages[''].name, pkg.name);
assert.equal(pkg.version, manifest.version);
assert.equal(lock.version, manifest.version);
assert.equal(lock.packages[''].version, manifest.version);
assert.equal(versions[manifest.version], manifest.minAppVersion);
assert.match(manifest.minAppVersion, /^\d+\.\d+\.\d+$/);
assert.match(manifest.description, /^[\x20-\x7e]{1,249}\.$/);
assert.doesNotMatch(manifest.description, /\bObsidian\b/i);
if (process.env.RELEASE_VERSION) assert.equal(process.env.RELEASE_VERSION, manifest.version);

const css = await read('styles.css');
assert.doesNotMatch(css, /!\s*important\b|@import\b|url\(\s*['"]?https?:/i);

const bundle = await read('main.js');
const allowedExternals = new Set(['obsidian', '@codemirror/state', '@codemirror/view']);
const imports = [...bundle.matchAll(/\brequire\(["']([^"']+)["']\)/g)].map(match => match[1]);
assert(imports.length > 0, 'Expected at least obsidian external import');
for (const imp of new Set(imports)) {
  assert(allowedExternals.has(imp), `Unexpected external require: ${imp}`);
}
assert.doesNotMatch(bundle, /\beval\s*\(|\bnew\s+Function\s*\(|\bfetch\s*\(|\bnew\s+(?:XMLHttpRequest|WebSocket|EventSource)\b|\brequestUrl\s*\(/);
assert.doesNotMatch(bundle, /\.innerHTML\s*=|\.outerHTML\s*=|\.insertAdjacentHTML\s*\(/);

const syntax = spawnSync(process.execPath, ['--check', fileURLToPath(path('main.js'))], { encoding: 'utf8' });
assert.equal(syntax.status, 0, syntax.stderr);

assert.match(await read('LICENSE'), /MIT License/);
const readme = await read('README.md');
assert.match(readme, /^# Cicero\n/);
assert.match(readme, /\(images\/cicero\.png\)/);
assert.deepEqual((await readFile(path('images/cicero.png'))).subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

for (const name of ['main.js', 'manifest.json', 'styles.css']) {
  const bytes = await readFile(path(name));
  assert(bytes.length > 0);
  console.log(`${name}: ${createHash('sha256').update(bytes).digest('hex')}`);
}
