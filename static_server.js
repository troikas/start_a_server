const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const root = path.resolve(process.argv[2] || '.');
const port = parseInt(process.env.PORT || '8080', 10);
const useTls = process.env.TLS === 'true';
const keyFile = process.env.KEY;
const certFile = process.env.CERT;

const mime = {
  '.html': 'text/html', '.htm': 'text/html',
  '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain',
  '.pdf': 'application/pdf', '.xml': 'application/xml', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

function getMime(p) { return mime[path.extname(p).toLowerCase()] || 'application/octet-stream'; }

function handler(req, res) {
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(root, urlPath);
  if (!filePath.startsWith(root + path.sep) && filePath !== root) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      return res.end('Not Found');
    }
    const stream = fs.createReadStream(filePath);
    res.writeHead(200, { 'Content-Type': getMime(filePath) });
    stream.pipe(res);
  });
}

if (useTls) {
  https.createServer(
    { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) },
    handler
  ).listen(port, () => console.log(`HTTPS server running on https://localhost:${port} for ${root}`));
} else {
  http.createServer(handler).listen(port, () => console.log(`HTTP server running on http://localhost:${port} for ${root}`));
}
