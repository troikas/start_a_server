const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const net = require('net');
const path = require('path');
const manager = require('./server_manager');

// The HTTPS server uses a self-signed certificate; the OS browser will warn about it.
app.commandLine.appendSwitch('disable-gpu');

let mainWindow = null;
let managerUrl = null;
let quitting = false;

function findFreePort(startPort) {
  return new Promise((resolve, reject) => {
    let port = startPort;
    const tryPort = () => {
      if (port > startPort + 50) return reject(new Error('No free port found'));
      const probe = net.createServer();
      probe.once('error', () => { port += 1; tryPort(); });
      probe.once('listening', () => {
        const freePort = probe.address().port;
        probe.close(() => resolve(freePort));
      });
      probe.listen(port, '127.0.0.1');
    };
    tryPort();
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 850,
    minWidth: 640,
    minHeight: 560,
    show: false,
    title: 'Start_a_Server',
    backgroundColor: '#1e1e2f',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  // No application menu at all: no File/Edit/View/Help bar.
  mainWindow.setMenuBarVisibility(false);
  mainWindow.setMenu(null);

  // "Open in Browser" should use the real browser, not a second Electron window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Keyboard shortcuts that used to come from the menu.
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    const key = (input.key || '').toLowerCase();
    if (ctrl && key === 'q') {
      event.preventDefault();
      app.quit();
    } else if (ctrl && key === 'w') {
      event.preventDefault();
      mainWindow.close();
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(managerUrl);
}

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  // Another instance of Start_a_Server is already running.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);

    ipcMain.handle('pick-folder', async () => {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Choose a folder to serve',
        properties: ['openDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      return result.filePaths[0];
    });

    ipcMain.handle('open-external', (_event, url) => {
      if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
        return shell.openExternal(url);
      }
      return false;
    });

    try {
      const port = await findFreePort(8080);
      const instance = await manager.startManager(port, '127.0.0.1');
      managerUrl = `http://127.0.0.1:${instance.port}`;
    } catch (err) {
      dialog.showErrorBox('Start_a_Server', `Could not start the local server manager:\n\n${err.message}`);
      app.quit();
      return;
    }

    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    manager.stopAll();
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    if (quitting) return;
    quitting = true;
    manager.stopAll();
  });
}
