const { app, BrowserWindow, dialog, shell, Menu } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

let mainWindow = null;
let pyProc = null;
let expressServer = null;
let isQuitting = false;

// Ensure single instance
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function findAvailablePort(preferredPort) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => {
      // Fallback to OS-assigned ephemeral port
      const fallback = net.createServer();
      fallback.unref();
      fallback.on('error', reject);
      fallback.listen(0, '127.0.0.1', () => {
        const { port } = fallback.address();
        fallback.close(() => resolve(port));
      });
    });
    server.listen(preferredPort, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function waitForHealth(url, timeoutMs = 45000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode >= 200 && res.statusCode < 500) {
          resolve();
        } else {
          retry();
        }
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (isQuitting) return reject(new Error('App is quitting'));
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Timed out waiting for ${url}`));
      }
      setTimeout(check, 400);
    };

    check();
  });
}

function startPythonEngine(flaskPort) {
  const userDataDir = app.getPath('userData');
  fs.mkdirSync(userDataDir, { recursive: true });

  const env = {
    ...process.env,
    FLASK_HOST: '127.0.0.1',
    FLASK_PORT: String(flaskPort),
    KDOWNLOAD_DATA_DIR: userDataDir,
    PYTHONIOENCODING: 'utf-8',
  };

  if (app.isPackaged) {
    const engineExe = path.join(process.resourcesPath, 'python', 'kdownload-engine.exe');
    const ffmpegExe = path.join(process.resourcesPath, 'ffmpeg.exe');
    if (fs.existsSync(ffmpegExe)) {
      env.FFMPEG_PATH = ffmpegExe;
    }

    pyProc = spawn(engineExe, [], {
      cwd: path.dirname(engineExe),
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } else {
    const rootDir = path.resolve(__dirname, '..');
    const venvPy = path.join(rootDir, '.venv-build', 'Scripts', 'python.exe');
    const pyCmd = fs.existsSync(venvPy) ? venvPy : 'python';
    const pyScript = path.join(rootDir, 'server.py');
    const ffmpegExe = path.join(rootDir, 'ffmpeg.exe');
    if (fs.existsSync(ffmpegExe)) {
      env.FFMPEG_PATH = ffmpegExe;
    }

    pyProc = spawn(pyCmd, [pyScript], {
      cwd: rootDir,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  }

  pyProc.stdout?.on('data', (d) => process.stdout.write(`[engine] ${d}`));
  pyProc.stderr?.on('data', (d) => process.stderr.write(`[engine] ${d}`));
  pyProc.on('exit', (code) => {
    console.log(`[engine] exited with code ${code}`);
    pyProc = null;
  });
}

function stopPythonEngine() {
  if (!pyProc || !pyProc.pid) return;
  const pid = pyProc.pid;
  pyProc = null;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      process.kill(pid, 'SIGTERM');
    }
  } catch (_) {}
}

function getSplashHtml() {
  const logoCandidates = [
    path.join(process.resourcesPath || '', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
  ];
  let logoTag = '<div class="logo">K</div>';
  for (const p of logoCandidates) {
    if (p && fs.existsSync(p)) {
      try {
        const b64 = fs.readFileSync(p).toString('base64');
        logoTag = `<img class="logo-img" src="data:image/png;base64,${b64}" alt="K.Download" />`;
        break;
      } catch (_) {}
    }
  }

  return `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>K-Download</title>
<style>
  html, body {
    margin: 0; padding: 0; height: 100%; width: 100%;
    background: radial-gradient(circle at top, #181326 0%, #090a10 70%);
    color: #f8fafc;
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    display: flex; align-items: center; justify-content: center;
    user-select: none; overflow: hidden;
  }
  .wrap { text-align: center; }
  .logo-img {
    width: 120px; height: 120px; margin: 0 auto 18px;
    border-radius: 24px; display: block;
    box-shadow: 0 14px 36px rgba(255, 0, 122, 0.3);
  }
  .logo {
    width: 68px; height: 68px; margin: 0 auto 18px;
    border-radius: 18px;
    background: linear-gradient(135deg, #ff007a, #a855f7, #6366f1);
    display: flex; align-items: center; justify-content: center;
    font-size: 36px; font-weight: 800; color: #fff;
    box-shadow: 0 12px 32px rgba(255, 0, 122, 0.35);
  }
  h1 { margin: 0 0 8px; font-size: 22px; font-weight: 700; letter-spacing: 0.4px; }
  p { margin: 0 0 22px; font-size: 13px; color: #94a3b8; }
  .spinner {
    width: 28px; height: 28px; margin: 0 auto;
    border: 3px solid rgba(255,255,255,0.12);
    border-top-color: #ff007a;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
</head>
<body>
  <div class="wrap">
    ${logoTag}
    <h1>K.Download</h1>
    <p>Starting download engine...</p>
    <div class="spinner"></div>
  </div>
</body>
</html>`)}`;
}

async function createMainWindow() {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(__dirname, '..', 'build', 'icon.ico');

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'K-Download',
    backgroundColor: '#090a10',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  Menu.setApplicationMenu(null);

  // Open external links in the user's default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://127.0.0.1:') || url.startsWith('http://localhost:')) {
      return { action: 'allow' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(getSplashHtml());
}

async function boot() {
  try {
    await createMainWindow();

    const flaskPort = await findAvailablePort(5000);
    const apiPort = await findAvailablePort(4000);

    // Configure environment for Express backend before requiring it
    process.env.FLASK_URL = `http://127.0.0.1:${flaskPort}`;
    process.env.KDOWNLOAD_DB_PATH = path.join(app.getPath('userData'), 'ytdl.db');

    // Provide native Windows folder picker to /api/browse_folder
    global.__kdownloadBrowseFolder = async (defaultPath) => {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: 'Select Download Folder',
        defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : app.getPath('downloads'),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
        return null;
      }
      return res.filePaths[0];
    };

    // Start Python engine and Express API server
    startPythonEngine(flaskPort);

    const staticDir = path.join(__dirname, '..', 'frontend', 'dist');
    const backend = require(path.join(__dirname, '..', 'backend', 'server.js'));
    const started = await backend.start({
      port: apiPort,
      host: '127.0.0.1',
      skipPythonSpawn: true,
      staticDir,
    });
    expressServer = started.server;

    // Wait for Python Flask engine to become ready
    await waitForHealth(`http://127.0.0.1:${flaskPort}/health`, 45000);

    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`http://127.0.0.1:${apiPort}`);
      setupAutoUpdater();
    }
  } catch (err) {
    console.error('Failed to start K-Download:', err);
    if (!isQuitting) {
      dialog.showErrorBox('K-Download Startup Error', String(err.message || err));
      app.quit();
    }
  }
}

function setupAutoUpdater() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', async (info) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const res = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Update Available',
      message: `K-Download v${info.version} is available!`,
      detail: `You are currently using v${app.getVersion()}. Would you like to download and install the update now?`,
      buttons: ['Update Now', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (res.response === 0) {
      mainWindow.setTitle(`K-Download — Downloading v${info.version}...`);
      autoUpdater.downloadUpdate().catch((err) => {
        console.error('[updater] download error:', err);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setProgressBar(-1);
          mainWindow.setTitle('K-Download');
        }
      });
    }
  });

  autoUpdater.on('download-progress', (progress) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const pct = Math.max(0, Math.min(100, Math.round(progress.percent || 0)));
    mainWindow.setProgressBar(pct / 100);
    mainWindow.setTitle(`K-Download — Downloading update (${pct}%)...`);
  });

  autoUpdater.on('update-downloaded', async (info) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setProgressBar(-1);
    mainWindow.setTitle('K-Download');

    const res = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Update Ready',
      message: `K-Download v${info.version} has been downloaded.`,
      detail: 'Restart now to install the update automatically.',
      buttons: ['Restart & Install Now', 'Install on Exit'],
      defaultId: 0,
      cancelId: 1,
    });
    if (res.response === 0) {
      isQuitting = true;
      if (expressServer) {
        try { expressServer.close(); } catch (_) {}
        expressServer = null;
      }
      stopPythonEngine();
      autoUpdater.quitAndInstall(false, true);
    }
  });

  autoUpdater.on('error', (err) => {
    console.error('[updater] error:', err && err.message ? err.message : err);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setProgressBar(-1);
      mainWindow.setTitle('K-Download');
    }
  });

  // Check for updates quietly a few seconds after launch
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch((err) => {
      console.error('[updater] check failed:', err && err.message ? err.message : err);
    });
  }, 4000);
}

app.whenReady().then(boot);

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', () => {
  isQuitting = true;
  if (expressServer) {
    try { expressServer.close(); } catch (_) {}
    expressServer = null;
  }
  stopPythonEngine();
});

app.on('will-quit', () => {
  stopPythonEngine();
});
