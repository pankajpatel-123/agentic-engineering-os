const http = require('node:http');
const {gunzipSync} = require('node:zlib');
const data = JSON.parse(gunzipSync(Buffer.from(process.argv.slice(1).join(''), 'base64')));
const assets = new Map(data.map((asset) => ['/' + asset.name, asset]));
http
  .createServer((req, res) => {
    let path;
    try {
      path = decodeURIComponent(req.url.split('?')[0]);
    } catch {
      res.writeHead(400);
      return res.end();
    }
    const asset = assets.get(path === '/' ? '/index.html' : path);
    if (!asset || !['HEAD', 'GET'].includes(req.method)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, {
      'content-type': asset.contentType + '; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
      'content-security-policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    res.end(req.method === 'GET' ? asset.body : undefined);
  })
  .listen(8080, '0.0.0.0');
