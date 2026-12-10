const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const mime = {
  '.html': 'text/html', '.htm': 'text/html',
  '.css': 'text/css', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.json': 'application/json', '.map': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv',
  '.pdf': 'application/pdf', '.xml': 'application/xml',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.wasm': 'application/wasm', '.zip': 'application/zip',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.ogg': 'audio/ogg',
};

const INDEX_FILES = ['index.html', 'index.htm'];

function getMime(p) { return mime[path.extname(p).toLowerCase()] || 'application/octet-stream'; }

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
}

function serveFile(req, res, filePath, stat) {
  res.writeHead(200, {
    'Content-Type': getMime(filePath),
    'Content-Length': stat.size,
  });
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

function findIndexFile(dirPath) {
  for (const name of INDEX_FILES) {
    const candidate = path.join(dirPath, name);
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch (e) { /* not there */ }
  }
  return null;
}

function serveListing(req, res, dirPath, urlPath) {
  fs.readdir(dirPath, { withFileTypes: true }, (err, entries) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(`Cannot read folder: ${err.message}`);
    }

    entries.sort((a, b) => {
      const aDir = a.isDirectory();
      const bDir = b.isDirectory();
      if (aDir !== bDir) return aDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    const rows = entries.map((entry) => {
      const isDir = entry.isDirectory();
      const label = entry.name + (isDir ? '/' : '');
      const href = encodeURIComponent(entry.name) + (isDir ? '/' : '');
      return `<li class="${isDir ? 'dir' : 'file'}"><a href="${href}">${escapeHtml(label)}</a></li>`;
    });

    if (urlPath !== '/') rows.unshift('<li class="dir"><a href="../">../</a></li>');

    const title = `Index of ${urlPath}`;
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, -apple-system, 'Segoe UI', Arial, sans-serif; margin: 2rem; color: #222; background: #fafafa; }
  h1 { font-size: 1.25rem; margin: 0 0 1rem; word-break: break-all; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { padding: .35rem .5rem; border-bottom: 1px solid #e5e5e5; }
  li a { color: #1558d6; text-decoration: none; word-break: break-all; }
  li a:hover { text-decoration: underline; }
  li.dir a { font-weight: 600; }
  footer { margin-top: 1.5rem; font-size: .8rem; color: #777; }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<ul>
${rows.join('\n')}
</ul>
<footer>Served by Start_a_Server</footer>
</body>
</html>`;

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.method === 'HEAD') return res.end();
    res.end(html);
  });
}

function createHandler(rootDir) {
  const root = path.resolve(rootDir);

  return function handler(req, res) {
    let urlPath;
    try {
      urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Bad Request');
    }
    if (urlPath === '') urlPath = '/';

    const filePath = path.join(root, urlPath);
    if (!filePath.startsWith(root + path.sep) && filePath !== root) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Forbidden');
    }

    fs.stat(filePath, (err, stat) => {
      if (err) return notFound(res);

      if (stat.isDirectory()) {
        // Redirect /folder -> /folder/ so relative links work.
        if (!urlPath.endsWith('/')) {
          res.writeHead(301, { Location: urlPath + '/' });
          return res.end();
        }
        const indexFile = findIndexFile(filePath);
        if (indexFile) {
          const indexStat = fs.statSync(indexFile);
          return serveFile(req, res, indexFile, indexStat);
        }
        return serveListing(req, res, filePath, urlPath);
      }

      if (!stat.isFile()) return notFound(res);
      serveFile(req, res, filePath, stat);
    });
  };
}

/**
 * Create an HTTP or HTTPS static file server.
 * Returns a promise resolving to { server, port, close }.
 */
function createStaticServer(options = {}) {
  const root = path.resolve(options.root || '.');
  const port = parseInt(options.port || '8080', 10);
  const host = options.host || '0.0.0.0';
  const handler = createHandler(root);

  const server = options.tls
    ? https.createServer(
        { key: fs.readFileSync(options.key), cert: fs.readFileSync(options.cert) },
        handler
      )
    : http.createServer(handler);

  const sockets = new Set();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve({
        server,
        port: server.address().port,
        close() {
          return new Promise((done) => {
            for (const socket of sockets) socket.destroy();
            server.close(() => done());
          });
        },
      });
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

function startFromCli() {
  const root = path.resolve(process.argv[2] || '.');
  const port = parseInt(process.env.PORT || '8080', 10);
  const tls = process.env.TLS === 'true';

  createStaticServer({
    root,
    port,
    tls,
    key: process.env.KEY,
    cert: process.env.CERT,
  }).then((instance) => {
    const scheme = tls ? 'https' : 'http';
    console.log(`${scheme.toUpperCase()} server running on ${scheme}://localhost:${instance.port} for ${root}`);
  }).catch((err) => {
    console.error(`Could not start server: ${err.message}`);
    process.exit(1);
  });
}

if (require.main === module) startFromCli();

module.exports = { createHandler, createStaticServer, getMime };
