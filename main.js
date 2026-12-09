const { app, BrowserWindow } = require('electron');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');

let mainWindow = null;
let serverProcess = null;

function startServerManager() {
  return new Promise((resolve) => {
    serverProcess = spawn(process.execPath, [path.join(__dirname, 'server_manager.js')], { stdio: 'ignore' });
    let attempts = 0;
    const tryConnect = () => {
      const socket = new net.Socket();
      socket.once('connect', () => { socket.destroy(); resolve(); });
      socket.once('error', () => { socket.destroy(); if (attempts < 40) { attempts++; setTimeout(tryConnect, 500); } else resolve(); });
      socket.connect(8080, '127.0.0.1');
    };
    tryConnect();
  });
}

app.whenReady().then(async () => {
  await startServerManager();
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 850,
    webPreferences: { nodeIntegration: false }
  });
  mainWindow.loadURL('http://localhost:8080');
});

app.on('window-all-closed', () => {
  // keep app running until user quits (desktop app behaviour)
});

app.on('will-quit', () => {
  if (serverProcess) serverProcess.kill('SIGTERM');
});

app.commandLine.appendSwitch('ignore-certificate-errors');
app.commandLine.appendSwitch('disable-gpu');
