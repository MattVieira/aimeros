// The new UI: public/next/** at /next/*, read from disk on every request like today's page.
const fs = require('fs');
const path = require('path');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};

module.exports = (ctx) => {
  const root = path.join(ctx.ROOT, 'public', 'next');
  const serve = async ({ url, res }) => {
    const miss = () => { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not found"}'); };
    let rel;
    try { rel = decodeURIComponent(url.pathname.replace(/^\/next\/?/, '')); } catch { return miss(); }
    const file = path.resolve(root, rel || 'index.html');
    if (!file.startsWith(root + path.sep) || rel.includes('\0')) return miss();
    let stat;
    try { stat = fs.statSync(file); } catch { return miss(); }
    if (!stat.isFile()) return miss();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  };
  ctx.route('GET', '/next', serve);
  ctx.route('GET', '/next/*', serve);
};
