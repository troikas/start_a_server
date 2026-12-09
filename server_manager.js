const http = require('http');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const SCRIPT_DIR = __dirname;
const PORT = process.env.PORT || 8080;
const running = new Map();

function startProcess(name, args, env, cwd) {
  const child = spawn(args[0], args.slice(1), { env: { ...process.env, ...env }, cwd: cwd || SCRIPT_DIR });
  running.set(name, child);
  child.stdout.on('data', (d) => console.log(`[${name}]`, d.toString().trim()));
  child.stderr.on('data', (d) => console.log(`[${name}:err]`, d.toString().trim()));
  child.on('exit', (code) => { running.delete(name); console.log(`[${name}] exited with code ${code}`); });
  return child;
}

function stopServer(name) {
  const child = running.get(name);
  if (child) {
    child.kill('SIGTERM');
    running.delete(name);
    return true;
  }
  return false;
}

function startServer(folder, server, port) {
  const key = `${server}:${folder}`;
  if (running.has(server)) stopServer(server);

  switch (server) {
    case 'php-server':
      return startProcess('php-server', ['php', '-S', `0.0.0.0:${port}`, '-t', folder]);
    case 'python-server':
      return startProcess('python-server', ['python3', '-m', 'http.server', String(port)], {}, folder);
    case 'node-server':
      return startProcess('node-server', ['node', 'static_server.js', folder], { PORT: String(port) });
    case 'https-server': {
      const certDir = fs.mkdtempSync('/tmp/opencode/https-');
      const key = path.join(certDir, 'key.pem');
      const cert = path.join(certDir, 'cert.pem');
      spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '365', '-subj', '/CN=localhost'], { stdio: 'ignore' });
      return startProcess('https-server', ['node', 'static_server.js', folder], { PORT: String(port), TLS: 'true', KEY: key, CERT: cert }, SCRIPT_DIR);
    }
    default:
      throw new Error(`Unknown server: ${server}`);
  }
}

function listRunning() {
  const out = {};
  for (const [name, child] of running.entries()) {
    out[name] = { pid: child.pid, running: !child.killed && child.exitCode === null };
  }
  return out;
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    const html = fs.readFileSync(path.join(SCRIPT_DIR, 'ui.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end(html);
  }
  if (req.method === 'GET' && req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ running: listRunning() }));
  }
  if (req.method === 'POST' && req.url === '/start') {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      const { folder, server, port } = JSON.parse(body || '{}');
      if (!folder || !server) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'folder and server are required' }));
      }
      try {
        const child = startServer(folder, server, port || '8080');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, server, port: port || '8080', pid: child.pid }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/stop') {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      const { server } = JSON.parse(body || '{}');
      const stopped = stopServer(server);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, stopped }));
    });
    return;
  }
  res.writeHead(404);
  res.end('Not Found');
});

server.listen(PORT, () => console.log(`Server manager UI running on http://localhost:${PORT}`));

function shutdown() {
  for (const child of running.values()) child.kill('SIGTERM');
  server.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
