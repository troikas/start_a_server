const http = require('http');
const net = require('net');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStaticServer } = require('./static_server');

const SCRIPT_DIR = __dirname;
const running = new Map();

function normalizePort(value) {
  const port = parseInt(value, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    const err = new Error(`Invalid port: ${value}`);
    err.statusCode = 400;
    throw err;
  }
  return port;
}

function validateFolder(folder) {
  if (!folder || typeof folder !== 'string') {
    const err = new Error('folder is required');
    err.statusCode = 400;
    throw err;
  }
  const dir = path.resolve(folder);
  let stat;
  try {
    stat = fs.statSync(dir);
  } catch (e) {
    const err = new Error(`Folder does not exist: ${dir}`);
    err.statusCode = 400;
    throw err;
  }
  if (!stat.isDirectory()) {
    const err = new Error(`Not a folder: ${dir}`);
    err.statusCode = 400;
    throw err;
  }
  return dir;
}

function friendlyError(err, port) {
  if (err && err.code === 'EADDRINUSE') {
    return new Error(`Port ${port} is already in use`);
  }
  if (err && err.code === 'ENOTDIR') {
    return new Error('Cannot start the server: invalid working directory');
  }
  return err;
}

function checkPortFree(port) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', (err) => reject(friendlyError(err, port)));
    probe.once('listening', () => probe.close(() => resolve()));
    probe.listen(port, '0.0.0.0');
  });
}

// Spawn an external server (php / python), wait until it is listening,
// and reject if it crashes first or the port is taken.
async function startProcess(name, command, args, options = {}, port) {
  await checkPortFree(port);
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(command, args, {
        // Never use __dirname here: inside a packaged app it points to app.asar,
        // which is a file, and spawn() fails with ENOTDIR.
        cwd: options.cwd || os.homedir(),
        env: { ...process.env, ...(options.env || {}) },
      });
    } catch (err) {
      return reject(err);
    }

    let output = '';
    const collect = (chunk) => {
      output = (output + chunk.toString()).slice(-4000);
      console.log(`[${name}]`, chunk.toString().trim());
    };
    if (child.stdout) child.stdout.on('data', collect);
    if (child.stderr) child.stderr.on('data', (chunk) => {
      output = (output + chunk.toString()).slice(-4000);
      console.log(`[${name}:err]`, chunk.toString().trim());
    });

    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(friendlyError(err, port));
    };

    child.once('error', (err) => {
      if (err.code === 'ENOENT') {
        return fail(new Error(`"${command}" was not found. Please install it first.`));
      }
      fail(err);
    });

    child.once('exit', (code) => {
      if (!settled) {
        fail(new Error(`${command} exited immediately (code ${code})${output ? `: ${output.trim()}` : ''}`));
        return;
      }
      const entry = running.get(name);
      if (entry && entry.child === child) {
        running.delete(name);
        console.log(`[${name}] exited with code ${code}`);
      }
    });

    waitForPort(port, 10000, () => child.exitCode !== null)
      .then(() => {
        if (child.exitCode !== null) {
          return fail(new Error(`${command} exited before it started listening on port ${port}`));
        }
        if (settled) return;
        settled = true;
        resolve(child);
      })
      .catch(fail);
  });
}

function waitForPort(port, timeoutMs, hasExited) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;

    const attempt = () => {
      if (hasExited && hasExited()) {
        return reject(new Error('process exited'));
      }
      const socket = net.connect({ port, host: '127.0.0.1' });
      const retry = () => {
        socket.destroy();
        if (Date.now() > deadline) {
          return reject(new Error(`server did not start listening on port ${port}`));
        }
        setTimeout(attempt, 150);
      };
      socket.setTimeout(500);
      socket.once('connect', () => { socket.destroy(); resolve(); });
      socket.once('error', retry);
      socket.once('timeout', retry);
    };

    attempt();
  });
}

async function startServer(folder, server, portValue) {
  const dir = validateFolder(folder);
  const port = normalizePort(portValue);
  const key = String(server);

  // One process per server type (matches the UI: Stop uses the server name).
  await stopServer(key);

  switch (server) {
    case 'php-server': {
      const child = await startProcess(
        key,
        'php',
        ['-S', `0.0.0.0:${port}`, '-t', dir],
        { cwd: dir },
        port
      );
      running.set(key, { child, folder: dir, port });
      return { server, folder: dir, port, pid: child.pid };
    }
    case 'python-server': {
      const child = await startProcess(
        key,
        'python3',
        ['-m', 'http.server', String(port)],
        { cwd: dir },
        port
      );
      running.set(key, { child, folder: dir, port });
      return { server, folder: dir, port, pid: child.pid };
    }
    case 'node-server': {
      let instance;
      try {
        instance = await createStaticServer({ root: dir, port });
      } catch (err) {
        throw friendlyError(err, port);
      }
      running.set(key, { staticServer: instance, folder: dir, port });
      return { server, folder: dir, port, pid: process.pid };
    }
    case 'https-server': {
      // Create a fresh self-signed certificate. On systems without OpenSSL
      // (typically Windows) fall back to the certificate bundled with the app.
      let certDir = fs.mkdtempSync(path.join(os.tmpdir(), 'start-a-server-'));
      let keyFile = path.join(certDir, 'key.pem');
      let certFile = path.join(certDir, 'cert.pem');
      const result = spawnSync('openssl', [
        'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
        '-keyout', keyFile, '-out', certFile, '-days', '3650',
        '-subj', '/CN=localhost',
        '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
      ], { stdio: 'ignore' });

      if (result.error || result.status !== 0) {
        fs.rmSync(certDir, { recursive: true, force: true });
        certDir = null;
        keyFile = path.join(SCRIPT_DIR, 'certs', 'key.pem');
        certFile = path.join(SCRIPT_DIR, 'certs', 'cert.pem');
        if (!fs.existsSync(keyFile) || !fs.existsSync(certFile)) {
          throw new Error('Could not create the HTTPS certificate. Is openssl installed?');
        }
      }

      let instance;
      try {
        instance = await createStaticServer({ root: dir, port, tls: true, key: keyFile, cert: certFile });
      } catch (err) {
        if (certDir) fs.rmSync(certDir, { recursive: true, force: true });
        throw friendlyError(err, port);
      }
      running.set(key, { staticServer: instance, folder: dir, port, certDir });
      return { server, folder: dir, port, pid: process.pid };
    }
    default: {
      const err = new Error(`Unknown server: ${server}`);
      err.statusCode = 400;
      throw err;
    }
  }
}

async function stopServer(name) {
  const entry = running.get(name);
  if (!entry) return false;
  running.delete(name);

  if (entry.child) {
    try { entry.child.kill('SIGTERM'); } catch (e) { /* already gone */ }
  }
  if (entry.staticServer) {
    try { await entry.staticServer.close(); } catch (e) { /* already closed */ }
  }
  if (entry.certDir) {
    fs.rmSync(entry.certDir, { recursive: true, force: true });
  }
  return true;
}

function stopAll() {
  for (const name of Array.from(running.keys())) stopServer(name);
}

function listRunning() {
  const out = {};
  for (const [name, entry] of running.entries()) {
    const alive = entry.child
      ? entry.child.exitCode === null && !entry.child.killed
      : true;
    out[name] = {
      folder: entry.folder,
      port: entry.port,
      pid: entry.child ? entry.child.pid : process.pid,
      running: alive,
    };
  }
  return out;
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function createManagerServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = (req.url || '/').split('?')[0];

      if (req.method === 'GET' && url === '/') {
        const html = fs.readFileSync(path.join(SCRIPT_DIR, 'ui.html'), 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(html);
      }

      if (req.method === 'GET' && url === '/status') {
        return sendJson(res, 200, { running: listRunning() });
      }

      if (req.method === 'POST' && url === '/start') {
        let payload;
        try {
          payload = JSON.parse((await readBody(req)) || '{}');
        } catch (e) {
          return sendJson(res, 400, { ok: false, error: 'Invalid JSON body' });
        }
        const { folder, server, port } = payload;
        if (!folder || !server) {
          return sendJson(res, 400, { ok: false, error: 'folder and server are required' });
        }
        try {
          const info = await startServer(folder, server, port || '8080');
          return sendJson(res, 200, { ok: true, ...info });
        } catch (e) {
          return sendJson(res, e.statusCode || 500, { ok: false, error: e.message });
        }
      }

      if (req.method === 'POST' && url === '/stop') {
        let payload;
        try {
          payload = JSON.parse((await readBody(req)) || '{}');
        } catch (e) {
          return sendJson(res, 400, { ok: false, error: 'Invalid JSON body' });
        }
        const stopped = await stopServer(payload.server);
        return sendJson(res, 200, { ok: true, stopped });
      }

      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
      }
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
  });
}

function startManager(port = 8080, host = '127.0.0.1') {
  const server = createManagerServer();
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      const actualPort = server.address().port;
      console.log(`Server manager UI running on http://${host}:${actualPort}`);
      resolve({ server, port: actualPort });
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

function shutdown() {
  stopAll();
  process.exit(0);
}

if (require.main === module) {
  const port = parseInt(process.env.PORT || '8080', 10);
  startManager(port, process.env.HOST || '127.0.0.1').catch((err) => {
    console.error(`Could not start the server manager: ${err.message}`);
    process.exit(1);
  });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { startManager, startServer, stopServer, stopAll, listRunning };
