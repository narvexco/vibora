import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, 'dist');
const types = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const server = createServer(async (req, res) => {
  let pathname = '/';
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
  } catch {
    pathname = '/';
  }
  const relative = normalize(pathname).replace(/^([/\\])+/, '');
  const candidate = resolve(join(dist, relative || 'index.html'));
  const insideDist = candidate === dist || candidate.startsWith(dist + sep);

  try {
    if (insideDist && (await stat(candidate)).isFile()) {
      res.writeHead(200, { 'Content-Type': types[extname(candidate)] || 'application/octet-stream' });
      createReadStream(candidate).pipe(res);
      return;
    }
  } catch {
    // Unknown paths are app routes; serve the SPA entry point below.
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  createReadStream(join(dist, 'index.html')).pipe(res);
});

server.on('error', (err) => {
  console.error('Vibora server error:', err.message);
  process.exit(1);
});

server.listen(4173, '127.0.0.1', () => {
  console.log('Vibora ready at http://127.0.0.1:4173/');
});
