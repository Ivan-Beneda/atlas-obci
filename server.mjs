import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { makeEndpoint } from './web/api.js';
import atlas from './web/atlas.json' with { type: 'json' };
const api = makeEndpoint(atlas);
const root = fileURLToPath(new URL('./web/', import.meta.url));
const types = {
  html: 'text/html;charset=UTF-8',
  js: 'text/javascript;charset=UTF-8',
  css: 'text/css;charset=UTF-8',
  svg: 'image/svg+xml',
  json: 'application/json',
  woff2: 'font/woff2',
  txt: 'text/plain;charset=UTF-8',
  webp: 'image/webp',
  glb: 'model/gltf-binary',
  bin: 'application/octet-stream',
  wasm: 'application/wasm',
  png: 'image/png',
  ogg: 'audio/ogg',
  woff: 'font/woff',
  mp3: 'audio/mpeg',
  gz: 'application/octet-stream',
};
const allowed = new Set(
  (await readdir(root, { withFileTypes: true }))
    .filter((d) => d.isFile() && Object.hasOwn(types, d.name.split('.').pop()))
    .map((d) => d.name)
);
export function listen(port = 0) {
  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405);
        res.end();
        return;
      }
      const u = new URL(req.url, 'http://127.0.0.1');
      const file = u.pathname.slice(1) || 'index.html';
      if (file === 'api/atlas') {
        const response = api(new Request(u));
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
        return;
      }
      if (!allowed.has(file)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const bytes = await readFile(join(root, file));
      res.writeHead(200, {
        'Content-Type': types[file.split('.').pop()],
        'X-Content-Type-Options': 'nosniff',
        'Content-Length': bytes.length,
        'Cache-Control': 'no-cache',
        'Referrer-Policy': 'no-referrer',
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch {
      res.writeHead(400);
      res.end();
    }
  });
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => ok(server));
  });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = await listen(Number(process.env.PORT ?? 4201));
  console.log('http://127.0.0.1:' + server.address().port + '/');
}
