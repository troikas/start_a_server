# Start_a_Server

A desktop/web application that lets you **start a web server on any folder you choose**, with the server type of your preference.

## What it does

You give it a folder, pick a server type, optionally set a port, and press **Start Server**.

The app then launches the appropriate server:

| Server type | Technology | Command used |
|---|---|---|
| `php-server` | PHP built-in web server | `php -S 0.0.0.0:<port> -t <folder>` |
| `node-server` | Custom Node.js static server | `node static_server.js <folder>` (HTTP) |
| `python-server` | Python `http.server` | `python3 -m http.server <port> <folder>` |
| `https-server` | Custom Node.js static server with TLS | self-signed cert via OpenSSL + HTTPS |

## Why this program

The original request (see `info.txt`) was:

> I want a program that will give me a folder, and I will choose what server will run on that folder.
> php-server, node-server, python-server, https-server.
> Make it in whichever language is better and faster for my machine.

The best and fastest runtime available on this machine for serving static content (with TLS support) is **Node.js**, which is why the core static server (`static_server.js`) is implemented in Node. The PHP and Python backends use their own native built-in servers for convenience.

## Features

- Pick a folder via text input or via **Browse Folder** (browser file picker with `webkitdirectory`).
- Choose the server type: `php-server`, `node-server`, `python-server`, `https-server`.
- Set the port (default `8080`).
- Start / Stop the server.
- Open the running server in the browser via **Open in Browser**.
- When `https-server` is used, the status link automatically uses `https://localhost:<port>` and the self-signed certificate is trusted via Electron's `--ignore-certificate-errors`.

## How to run

### Web version

```bash
node /home/username/tmp/start_a_server/server_manager.js
```

Then open: <http://localhost:8080>

### Desktop version (Electron)

```bash
cd /home/username/tmp/start_a_server
npm start
```

or:

```bash
npx electron .
```

This opens a desktop window that loads the UI served by the backend on `http://localhost:8080`.

## Installation

### Debian / Ubuntu (deb, x64)

```bash
sudo dpkg -i /home/username/tmp/start_a_server/dist/start-a-server_1.0.0_amd64.deb
sudo apt install -f   # fix missing dependencies if any
start-a-server        # or launch from application menu
```

### Debian / Ubuntu (deb, ARM64 — Raspberry Pi 3)

```bash
sudo dpkg -i /home/username/tmp/start_a_server/dist/start-a-server_1.0.0_arm64.deb
sudo apt install -f
start-a-server
```

### Windows

Run the installer:

```
/home/username/tmp/start_a_server/dist/Start_a_Server Setup 1.0.0.exe
```

or run the unpacked exe from:

```
/home/username/tmp/start_a_server/dist/win-unpacked/
```

### Build your own packages

```bash
npx electron-builder --linux deb          # deb (current arch)
npx electron-builder --linux deb --arm64  # deb (arm64 — Pi 3 / Raspberry Pi 64-bit)
npx electron-builder --win nsis           # Windows NSIS installer
```

## Project structure

```
start_a_server/
├── info.txt              # original request
├── start_server.sh      # terminal/bash launcher (fallback)
├── static_server.js     # Node.js static server (HTTP + HTTPS/TLS)
├── server_manager.js    # Node backend: spawns servers, REST API (/start, /stop, /status)
├── ui.html              # Frontend UI (folder input, server select, port, start/stop/open)
├── main.js              # Electron main process (spawns backend, opens BrowserWindow)
├── package.json         # npm + electron-builder config
└── dist/                # build artifacts
    ├── start-a-server_1.0.0_amd64.deb
    ├── start-a-server_1.0.0_arm64.deb
    ├── Start_a_Server Setup 1.0.0.exe
    └── linux-unpacked/ / linux-arm64-unpacked/ / win-unpacked/
```

## API of the backend (used by the UI)

- `GET /` → serves the UI
- `POST /start` body: `{ "folder": "...", "server": "php-server\|node-server\|python-server\|https-server", "port": "8080" }` → spawns server
- `POST /stop` body: `{ "server": "python-server" }` → stops server
- `GET /status` → list running servers

## Notes

- The HTTPS server uses a self-signed certificate generated at runtime (`CN=localhost`) via OpenSSL; Electron allows it via `--ignore-certificate-errors`.
- Default port is `8080`.
- The UI opens the URL as `http://localhost:<port>` for plain servers and `https://localhost:<port>` for the HTTPS server.
