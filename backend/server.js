// server.js — Node.js / Express API gateway for K-Download
// Sits between the React frontend (port 3000) and Python Flask (port 5000)
// Persists all job data in SQLite (ytdl.db)

require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const path    = require('path');
const { spawn } = require('child_process');
const db      = require('./db');

const app  = express();
const PORT = process.env.PORT || 4000;

// ── Middleware ───────────────────────────────────────────────────────────────
app.use(cors({
  origin: [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:4000',
    'http://127.0.0.1:4000',
    'http://localhost:5000',
  ],
}));
app.use(express.json());

// ── Routes ───────────────────────────────────────────────────────────────────
const downloadRoutes = require('./routes/downloads');
const folderRoutes   = require('./routes/folder');
const historyRoutes  = require('./routes/history');
const contactRoutes  = require('./routes/contact');

app.use('/api', downloadRoutes);        // /api/info, /api/download, /api/status/:id
app.use('/api', folderRoutes);          // /api/folder, /api/browse_folder
app.use('/api', contactRoutes);         // /api/contact
app.use('/api/history', historyRoutes); // /api/history (GET, DELETE)

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ ok: true, port: PORT }));

// ── Auto-start Python Flask backend ──────────────────────────────────────────
function resolvePythonCommand() {
  const fs = require('fs');
  const { spawnSync } = require('child_process');

  const venvPyPosix = path.resolve(__dirname, '..', '.venv', 'bin', 'python');
  const venvPyWin = path.resolve(__dirname, '..', '.venv', 'Scripts', 'python.exe');
  if (fs.existsSync(venvPyWin)) return venvPyWin;
  if (fs.existsSync(venvPyPosix)) return venvPyPosix;

  if (process.env.PYTHON && fs.existsSync(process.env.PYTHON)) return process.env.PYTHON;
  if (process.env.PY && fs.existsSync(process.env.PY)) return process.env.PY;

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const winCandidates = [
      path.join(localAppData, 'Programs', 'Python', 'Python313', 'python.exe'),
      path.join(localAppData, 'Programs', 'Python', 'Python312', 'python.exe'),
      path.join(localAppData, 'Programs', 'Python', 'Python311', 'python.exe'),
      path.join(localAppData, 'Programs', 'Python', 'Python310', 'python.exe'),
      'C:\\Python313\\python.exe',
      'C:\\Python312\\python.exe',
      'C:\\Python311\\python.exe',
      'C:\\Python310\\python.exe',
    ];

    for (const p of winCandidates) {
      if (fs.existsSync(p)) {
        try {
          const res = spawnSync(p, ['--version'], { stdio: 'ignore' });
          if (res.status === 0) return p;
        } catch (_) {}
      }
    }
  }

  const candidates = process.platform === 'win32'
    ? ['py', 'python', 'python3']
    : ['python3', 'python'];

  for (const cmd of candidates) {
    try {
      const res = spawnSync(cmd, ['--version'], { stdio: 'ignore' });
      if (res.status === 0) return cmd;
    } catch (_) {}
  }

  return process.platform === 'win32' ? 'py' : 'python3';
}

function startPythonBackend() {
  const pyScript = path.resolve(__dirname, '..', 'server.py');
  const pyCmd = resolvePythonCommand();

  console.log(`🧰  Starting Python backend with: ${pyCmd} ${pyScript}`);

  const py = spawn(pyCmd, [pyScript], {
    cwd: path.resolve(__dirname, '..'),
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  py.stdout.on('data', (data) => {
    process.stdout.write(`[python] ${data}`);
  });
  py.stderr.on('data', (data) => {
    process.stderr.write(`[python] ${data}`);
  });
  py.on('error', (err) => {
    console.error('❌  Failed to start Python backend:', err.message);
  });
  py.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`⚠️   Python backend exited with code ${code}`);
    }
  });

  return py;
}

// ── Boot ─────────────────────────────────────────────────────────────────────
async function start(options = {}) {
  const fs = require('fs');
  const listenPort = options.port !== undefined ? options.port : PORT;
  const listenHost = options.host || '0.0.0.0';
  let pyProc = null;

  if (!options.skipPythonSpawn) {
    // Start Python Flask first
    pyProc = startPythonBackend();

    // Auto-reload Python backend when server.py is modified
    const pyScriptPath = path.resolve(__dirname, '..', 'server.py');
    let reloadTimer = null;
    try {
      fs.watch(pyScriptPath, (eventType) => {
        if (eventType === 'change') {
          clearTimeout(reloadTimer);
          reloadTimer = setTimeout(() => {
            console.log('\n🔄 server.py modified, reloading Python backend...');
            try { pyProc.kill(); } catch (_) {}
            pyProc = startPythonBackend();
          }, 500);
        }
      });
    } catch (_) {}
  }

  // Optional static frontend serving (used by Electron desktop app & production)
  if (options.staticDir && fs.existsSync(options.staticDir)) {
    app.use(express.static(options.staticDir));
    app.get(/^(?!\/api(?:\/|$)|\/health$).*/, (req, res) => {
      res.sendFile(path.join(options.staticDir, 'index.html'));
    });
  }

  try {
    await db.initDb();
    console.log('✅  SQLite database ready  (ytdl.db)');
  } catch (err) {
    console.error('❌  Database init failed:', err.message);
    if (require.main === module) process.exit(1);
    throw err;
  }

  const server = await new Promise((resolve, reject) => {
    const srv = app.listen(listenPort, listenHost, () => {
      const actualPort = srv.address().port;
      console.log('');
      console.log('┌─────────────────────────────────────────────┐');
      console.log(`│  🚀  Node.js API running on port ${actualPort}       │`);
      console.log('│  📦  React frontend  →  http://localhost:3000 │');
      console.log('│  🐍  Python Flask   →  http://localhost:5000  │');
      console.log('│  🗄️   Database       →  ytdl.db (SQLite)       │');
      console.log('└─────────────────────────────────────────────┘');
      console.log('');
      resolve(srv);
    });
    srv.on('error', reject);
  });

  // Kill Python process when Node exits
  const cleanup = () => { if (pyProc) { try { pyProc.kill(); } catch (_) {} } };
  if (require.main === module) {
    process.on('exit', cleanup);
    process.on('SIGINT', () => { cleanup(); process.exit(); });
    process.on('SIGTERM', () => { cleanup(); process.exit(); });
  }

  return { server, port: server.address().port, cleanup };
}

if (require.main === module) {
  start();
}

module.exports = { app, start };
