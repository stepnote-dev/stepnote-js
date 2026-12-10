// Builds dev/preview.html from docs/examples.md and the spec repo's conformance/*.stepnote.
import fs from 'node:fs';
import path from 'node:path';
import { BASICS } from '../src/templates';
import { extractBlocks } from './extract';
import { conformanceDir } from './spec-dir';

const root = path.resolve(import.meta.dirname, '..');
const samples: { title: string; src: string; from?: string }[] = [];
// the sample notes, for [[Note#Heading]] links, and their blocks as samples
const vaultDir = path.join(root, 'examples/notes');
const walk = (d: string): string[] =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.md') ? [path.join(d, e.name)] : []));
const notes = walk(vaultDir).map((p) => ({ path: path.relative(vaultDir, p), text: fs.readFileSync(p, 'utf8') }));
const ex = path.join(root, 'docs/examples.md');
if (fs.existsSync(ex)) {
  const text = fs.readFileSync(ex, 'utf8');
  extractBlocks(text).forEach((src, i) => {
    const name = src.match(/^(?:figure|pattern|routine|title):\s*(.+)$/m)?.[1] ?? `Example ${i + 1}`;
    samples.push({ title: `docs: ${name}`, src });
  });
}
for (const n of notes)
  extractBlocks(n.text).forEach((src) => {
    const name = src.match(/^(?:figure|pattern|routine|title):\s*(.+)$/m)?.[1] ?? n.path;
    samples.push({ title: `vault: ${name}`, src, from: n.path });
  });
const cdir = conformanceDir;
for (const f of fs
  .readdirSync(cdir)
  .filter((f) => f.endsWith('.stepnote'))
  .sort())
  samples.push({ title: `conformance: ${f}`, src: fs.readFileSync(path.join(cdir, f), 'utf8') });
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
for (const b of BASICS) samples.push({ title: `basic: ${b.title}`, src: b.src });
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Stepnote preview</title>
<style>
body{font:14px system-ui,sans-serif;margin:0;padding:16px 24px;background:#fff;color:#161b22}
body.theme-dark{background:#1e1e1e;color:#ddd;--background-primary:#1e1e1e;--text-normal:#ddd;--text-muted:#999;--text-faint:#666;--background-modifier-border:#333;--background-secondary:#2a2a2a}
section{border-top:1px solid #ddd;padding:8px 0 24px}pre{background:#f3f4f6;padding:8px;font-size:12px;max-width:760px;overflow:auto}
.theme-dark pre{background:#2a2a2a}
.ctl{position:sticky;top:0;background:inherit;padding:8px 0;z-index:2;display:flex;gap:12px}
${css}
</style></head><body>
<div class="ctl"><select id="layout"><option value="progression">Movement (absolute)</option><option value="panels">Movement by panel</option><option value="in-place">In place (relative)</option></select>
<select id="partner"><option value="none">Lead only</option><option value="follow">Follow only</option><option value="split">Split</option><option value="overlay">Overlay</option></select>
<label><input type="checkbox" id="hints" checked> honor hints</label>
<label><input type="checkbox" onchange="document.body.classList.toggle('theme-dark',this.checked)"> dark</label></div>
<div id="out"></div>
<script>window.STEPNOTE_SAMPLES=${JSON.stringify(samples).replace(/</g, '\\u003c')};window.STEPNOTE_NOTES=${JSON.stringify(notes).replace(/</g, '\\u003c')};</script>
<script>${fs.readFileSync(path.join(root, 'dev/preview.js'), 'utf8').replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
fs.writeFileSync(path.join(root, 'dev/preview.html'), html);
console.log(`dev/preview.html: ${samples.length} samples`);
