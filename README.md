# Start_a_Server

A desktop/web application that lets you **start a web server on any folder you choose**, with the server type of your preference.

## What it does

You give it a folder, pick a server type, optionally set a port, and press **Start Server**.

The app then launches the appropriate server:

| Server type | Technology | Command used |
|---|---|---|
| `php-server` | PHP built-in web server | `php -S 0.0.0.0:<port> -t <folder>` |
| `node-server` | Built-in Node.js static server | served directly by the app (HTTP) |
| `python-server` | Python `http.server` | `python3 -m http.server <port>` (in the folder) |
| `https-server` | Built-in Node.js static server with TLS | self-signed cert via OpenSSL + HTTPS |

## Why this program

The original request (see `info.txt`) was:

> I want a program that will give me a folder, and I will choose what server will run on that folder.
> php-server, node-server, python-server, https-server.
> Make it in whichever language is better and faster for my machine.

The best and fastest runtime available on this machine for serving static content (with TLS support) is **Node.js**, which is why the core static server (`static_server.js`) is implemented in Node. The PHP and Python backends use their own native built-in servers for convenience.

## Features

- Native **Browse Folder** dialog in the desktop app (type the path manually in the web version).
- Choose the server type: `php-server`, `node-server`, `python-server`, `https-server`.
- Set the port (default `8000`).
- Start / Stop the server, plus **Open in Browser** (opens the system browser).
- `node-server` / `https-server` serve `index.html`/`index.htm`, and show a browsable **directory listing** for folders that have no index file (so any folder opens, not just sites with an index).
- No application menu bar — just the app window.
- One running instance only: launching the installed app again focuses the existing window instead of opening more.
- The internal UI is served on a free local port (`127.0.0.1:8080+`) so it never collides with the server you start.
- When the app quits, every server it started is stopped too.

## How to run

### Web version

```bash
npm run web
# or: node server_manager.js
```

Then open: <http://127.0.0.1:8080>

### Desktop version (Electron)

```bash
cd /home/username/tmp/start_a_server
npm start
```

or:

```bash
npx electron .
```

This opens a desktop window that loads the UI served by the internal backend.

## Installation

### Download the installers (GitHub Releases)

All prebuilt installers are attached to the [v1.0.0 release](https://github.com/troikas/start_a_server/releases/tag/v1.0.0):

| Platform | File |
|---|---|
| Debian / Ubuntu (x86_64) | `start-a-server_1.0.0_amd64.deb` |
| Debian / Ubuntu (ARM64, Raspberry Pi OS 64-bit) | `start-a-server_1.0.0_arm64.deb` |
| Raspberry Pi 3 / 3 B+ (32-bit armhf / armv7l) | `start-a-server_1.0.0_armv7l.deb` |
| Windows | `Start_a_Server Setup 1.0.0.exe` |

Direct download example:

```bash
wget https://github.com/troikas/start_a_server/releases/download/v1.0.0/start-a-server_1.0.0_armv7l.deb
```

### Debian / Ubuntu (deb, x64)

```bash
sudo dpkg -i /home/username/tmp/start_a_server/dist/start-a-server_1.0.0_amd64.deb
sudo apt install -f   # fix missing dependencies if any
start-a-server        # or launch from the application menu
```

### Debian / Ubuntu (deb, ARM64)

```bash
sudo dpkg -i /home/username/tmp/start_a_server/dist/start-a-server_1.0.0_arm64.deb
sudo apt install -f
start-a-server
```

### Raspberry Pi 3 / 3 B+ (deb, 32-bit armhf / armv7l)

For the 32-bit Raspberry Pi OS (the "Legacy" 32-bit image), use the `armv7l` build:

```bash
sudo dpkg -i /home/username/tmp/start_a_server/dist/start-a-server_1.0.0_armv7l.deb
sudo apt install -f
start-a-server
```

If you run a **64-bit** Raspberry Pi OS, install the `arm64` package above instead.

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
npm run build:linux        # deb, x64 (current arch)
npm run build:linux:arm64  # deb, arm64 (Raspberry Pi 64-bit OS)
npm run build:linux:armv7l # deb, armhf (Raspberry Pi 32-bit OS)
npm run build:win          # Windows NSIS installer
npm run build:all          # all of the above
```

## Project structure

```
start_a_server/
├── info.txt              # original request
├── start_server.sh       # terminal/bash launcher (fallback)
├── static_server.js      # Node.js static server (HTTP + HTTPS/TLS + folder listing)
├── server_manager.js     # Backend: runs servers, REST API (/start, /stop, /status)
├── ui.html               # Frontend UI (folder, server select, port, start/stop/open)
├── preload.js            # Safe Electron bridge (folder dialog, open external URL)
├── main.js               # Electron main process (no menu bar, single instance)
├── package.json          # npm + electron-builder config
└── dist/                 # build artifacts
    ├── start-a-server_1.0.0_amd64.deb
    ├── start-a-server_1.0.0_arm64.deb
    ├── start-a-server_1.0.0_armv7l.deb
    ├── Start_a_Server Setup 1.0.0.exe
    └── linux-unpacked/ / linux-arm64-unpacked/ / linux-armv7l-unpacked/ / win-unpacked/
```

## API of the backend (used by the UI)

The manager listens on `127.0.0.1` only.

- `GET /` → serves the UI
- `POST /start` body: `{ "folder": "...", "server": "php-server|node-server|python-server|https-server", "port": "8000" }` → starts the server
- `POST /stop` body: `{ "server": "python-server" }` → stops it
- `GET /status` → list running servers

## Notes

- The app is single-instance: a second launch focuses the already-open window.
- The `node-server` and `https-server` are served inside the app itself, so they work even if Node.js is not installed system-wide.
- `php-server` and `python-server` need `php` / `python3` installed and available in `PATH`.
- The HTTPS server generates a fresh self-signed certificate at runtime (`CN=localhost`) with OpenSSL. If OpenSSL is not installed, the `https-server` cannot start (the other server types still work). The system browser will show a certificate warning the first time.
- Default server port is `8000`; the internal UI port is chosen automatically (`8080` or the next free port).
