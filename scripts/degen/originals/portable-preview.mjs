import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import collections from '../../../src/degen/originals/collections.json' with { type: 'json' };

const [workspace, output] = process.argv.slice(2);
assert(workspace && output, 'Usage: portable-preview.mjs WORKSPACE OUTPUT.html');
const review = {};
for (const set of collections) for (const kind of ['hero', 'card']) {
  const file = set.id + '-' + kind + '.webp';
  review[file] = 'data:image/webp;base64,' + (await readFile(join(workspace, 'review', file))).toString('base64');
}

const entry = resolve('src/degen/originals/preview-entry.jsx');
const component = resolve('src/degen/originals/StarterOriginals.tsx');
const [bundle] = await build({
  configFile: false, publicDir: false, logLevel: 'silent', define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{
    name: 'starter-originals-html-preview',
    resolveId(id) { if (id === entry) return id; },
    load(id) {
      if (id !== entry) return;
      return `import React from 'react';
        import { createRoot } from 'react-dom/client';
        import StarterOriginals from ${JSON.stringify(component)};
        const artwork = JSON.parse(document.getElementById('reference-art').textContent);
        createRoot(document.getElementById('app')).render(React.createElement(StarterOriginals, {
          review: true, reviewArt: artwork
        }));`;
    },
  }],
  build: { write: false, cssCodeSplit: false, lib: { entry, name: 'StarterOriginalsPreview', formats: ['iife'] } },
});
const js = bundle.output.find(asset => asset.type === 'chunk').code.replaceAll('</script', '<\\/script');
const css = bundle.output.filter(asset => asset.type === 'asset' && asset.fileName.endsWith('.css')).map(asset => asset.source).join('\n');
const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>DeØen Starter Originals · Revision 2 review</title>
<style>html{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#111}button,select{font:inherit}${css}</style>
<main id="app"></main>
<script type="application/json" id="reference-art">${JSON.stringify(review)}</script>
<script>${js}</script>
</html>
`;
await writeFile(output, html, { mode: 0o600 });
console.log('Built portable reference-art preview.');
