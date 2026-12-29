// 本地静态预览：node scripts/serve.mjs <目录> <端口>
// 行为尽量贴近 Cloudflare Pages：目录补 index.html、无斜杠的目录地址 308 到带斜杠、找不到时返回 404.html 和 404 状态码。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', process.argv[2] || 'dist');
const port = Number(process.argv[3] || process.env.PORT || 4330);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon',
};
const COMPRESSIBLE = /\.(html|css|js|mjs|json|xml|txt|svg)$/;

if (!fs.existsSync(root)) { console.error(`目录不存在：${root}，请先运行 npm run build`); process.exit(1); }

function send(req, res, file, status = 200) {
  const ext = path.extname(file);
  const headers = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' };
  headers['Cache-Control'] = /[\\/]_astro[\\/]|[\\/]images[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache';
  let body = fs.readFileSync(file);
  if (COMPRESSIBLE.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    body = zlib.gzipSync(body);
    headers['Content-Encoding'] = 'gzip';
    headers.Vary = 'Accept-Encoding';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  const target = path.join(root, pathname);
  if (!target.startsWith(root)) { res.writeHead(403); return res.end(); }
  const notFound = () => {
    const f = path.join(root, '404.html');
    return fs.existsSync(f) ? send(req, res, f, 404) : (res.writeHead(404), res.end('404'));
  };
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    if (!pathname.endsWith('/')) { res.writeHead(308, { Location: pathname + '/' }); return res.end(); }
    const idx = path.join(target, 'index.html');
    return fs.existsSync(idx) ? send(req, res, idx) : notFound();
  }
  if (fs.existsSync(target)) return send(req, res, target);
  return notFound();
}).listen(port, '127.0.0.1', () => console.log(`预览：http://localhost:${port}/ （目录 ${path.relative(process.cwd(), root) || '.'}）`));
