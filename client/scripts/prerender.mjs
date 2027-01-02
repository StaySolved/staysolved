// client/scripts/prerender.mjs
// The second half of `npm run build`: draws the demo site's public pages to HTML
// (src/prerender.js) and leaves them in build/.public-pages.json for the server
// (server/middleware/serveClient.js). The file's name starts with a dot, so it is never
// served as a page of its own. A plant's own install has no public pages and never uses it.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const client = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(client, 'build', '.public-pages.json');
const workspace = path.join(client, 'node_modules', '.prerender');

// The same code and settings as the app's own build, for Node instead of the browser
await build({
  root: client,
  configFile: path.join(client, 'vite.config.mjs'),
  mode: 'production',
  logLevel: 'error',
  ssr: { noExternal: true },
  build: {
    ssr: 'src/prerender.js',
    outDir: workspace,
    emptyOutDir: true,
    copyPublicDir: false,
    rolldownOptions: { output: { entryFileNames: '[name].mjs', chunkFileNames: '[name]-[hash].mjs' } }
  }
});

const { renderPublicPages } = await import(pathToFileURL(path.join(workspace, 'prerender.mjs')));
const pages = renderPublicPages();
for (const [page, html] of Object.entries(pages)) {
  const words = html.replace(/<style>.*?<\/style>/s, '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  // A page that came out empty would be sent empty: better no build
  if (words < 200 || !html.includes('<h1')) throw new Error(`${page} was drawn with ${words} words and ${html.includes('<h1') ? 'a' : 'no'} heading`);
  console.log(`drew ${page}: ${words} words, ${Math.round(html.length / 1024)} kB`);
}
fs.writeFileSync(target, JSON.stringify(pages));
fs.rmSync(workspace, { recursive: true, force: true });
// (what the app's code left open, such as a timer, must not keep the build waiting)
process.exit(0);
