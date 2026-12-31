// Bundles the modular ES codebase into a single self-contained HTML build in dist/standalone.html
// and validates bundled JavaScript syntax using node:vm

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const moduleOrder = [
  'src/shared/constants.js',
  'src/shared/weapons.js',
  'src/shared/maps.js',
  'src/shared/simulation.js',
  'src/client/storage.js',
  'src/client/audio.js',
  'src/client/transport.js',
  'src/client/renderer.js',
  'src/client/ui.js',
  'src/client/touchControls.js',
  'src/client/main.js',
];

function stripImportsAndExports(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*export\s+(const|let|var|function|class)\s+/gm, '$1 ')
    .replace(/^\s*export\s+\{[\s\S]*?\};?\s*$/gm, '');
}

const jsChunks = moduleOrder.map((rel) => {
  const full = path.join(ROOT, rel);
  const raw = fs.readFileSync(full, 'utf8');
  return `// ---- ${rel} ----\n${stripImportsAndExports(raw)}`;
});

const bundledJs = `(function () {\n'use strict';\n${jsChunks.join('\n\n')}\n})();`;

// Syntax-check the bundled JS with Node's VM compiler
new vm.Script(bundledJs, { filename: 'endless_war_bundle.js' });

let css = fs.readFileSync(path.join(ROOT, 'styles/main.css'), 'utf8');
// Scope variables onto #app instead of :root for clean Generative UI compliance
css = css.replace(':root {', '#app {');
// Ensure minimum font-size >= 12px (0.75rem) across labels
css = css.replace(/0\.(66|68|70|72|74)rem/g, '0.75rem');

let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
html = html.replace(
  '<link rel="stylesheet" href="./styles/main.css" />',
  `  <style>\n${css}\n  </style>`
);
html = html.replace(
  '<script type="module" src="./src/client/main.js"></script>',
  `<script>\n${bundledJs}\n  </script>`
);

const distDir = path.join(ROOT, 'dist');
fs.mkdirSync(distDir, { recursive: true });
const outPath = path.join(distDir, 'standalone.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`[PASS] Bundled & VM-syntax-verified standalone HTML (${Math.round(html.length / 1024)} KB) -> ${outPath}`);
