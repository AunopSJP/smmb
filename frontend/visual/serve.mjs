// เสิร์ฟ build production (โฟลเดอร์ที่ระบุ) บนพอร์ต 4212 + proxy /api /v1 ไป backend e2e (3211)
// ใช้ถ่ายภาพเทียบ (visual regression) ของงานย้ายสไตล์ — ให้ cascade เหมือนของที่ deploy จริง
//   node visual/serve.mjs <dist-dir> [port]
import { createServer, request as httpRequest } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? 'dist/smmb-web/browser');
const port = Number(process.argv[3] ?? 4212);
const api = { host: '127.0.0.1', port: Number(process.argv[4] ?? process.env.API_PORT ?? 3211) };
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon', '.txt': 'text/plain',
};

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/v1')) {
    const p = httpRequest({ ...api, path: req.url, method: req.method, headers: { ...req.headers, host: `localhost:${api.port}` } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    p.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(p);
    return;
  }
  let file = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html'); // SPA fallback
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`serving ${root} on http://localhost:${port}`));
