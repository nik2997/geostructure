// Stereonet 3D build: joins src/ into a single self-contained index.html.
// Usage: node build.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('./', import.meta.url);
const src = new URL('src/', root);
const read = (p) => readFileSync(new URL(p, src), 'utf8');
const files = (kind) => readdirSync(new URL(`${kind}/`, src)).filter((f) => f.endsWith(`.${kind}`)).sort();

const css = files('css').map((f) => read(`css/${f}`).trimEnd()).join('\n');
const js = files('js').map((f) => read(`js/${f}`).trimEnd()).join('\n');
const html = read('index.html')
  .replace('{{CSS}}', () => css)
  .replace('{{JS}}', () => js);

writeFileSync(new URL('index.html', root), html);
console.log(`index.html: ${(Buffer.byteLength(html) / 1048576).toFixed(2)} MB, ${files('css').length} css + ${files('js').length} js modules`);
