// server.js — Node.js / Express API gateway for K99-YT Downloader
// Sits between the React frontend (port 3000) and Python Flask (port 5000)
// Persists all job data in SQLite (ytdl.db)

const express = require('express');
const cors    = require('cors');
const path    = require('path');
const { spawn } = require('child_process');
const db      = require('./db');

const app  = express();
const PORT = process.env.PORT || 4000;

// ── Middleware ───────────────────────────────────────────────────────────────
app.use(cors({ origin: ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:5000'] }));
app.use(express.json());

// ── Routes ───────────────────────────────────────────────────────────────────
const downloadRoutes = require('./routes/downloads');
const folderRoutes   = require('./routes/folder');
const historyRoutes  = require('./routes/history');

app.use('/api', downloadRoutes);        // /api/info, /api/download, /api/status/:id
app.use('/api', folderRoutes);          // /api/folder, /api/browse_folder
app.use('/api/history', historyRoutes); // /api/history (GET, DELETE)

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ ok: true, port: PORT }));

// ── Auto-start Python Flask backend ──────────────────────────────────────────
function startPythonBackend() {
  const pyScript = path.resolve(__dirname, '..', 'server.py');

  // Determine Python executable: prefer a project venv, then PYTHON env, then system python3
  const fs = require('fs');
  const venvPyPosix = path.resolve(__dirname, '..', '.venv', 'bin', 'python');
  const venvPyWin = path.resolve(__dirname, '..', '.venv', 'Scripts', 'python.exe');
  const envPython = process.env.PYTHON || process.env.PY;
  let pyCmd = envPython || 'python3';

  if (fs.existsSync(venvPyPosix)) {
    pyCmd = venvPyPosix;
  } else if (fs.existsSync(venvPyWin)) {
    pyCmd = venvPyWin;
  }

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
async function start() {
  // Start Python Flask first
  const pyProc = startPythonBackend();

  try {
    await db.initDb();
    console.log('✅  SQLite database ready  (ytdl.db)');
  } catch (err) {
    console.error('❌  Database init failed:', err.message);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log('');
    console.log('┌─────────────────────────────────────────────┐');
    console.log(`│  🚀  Node.js API running on port ${PORT}       │`);
    console.log('│  📦  React frontend  →  http://localhost:3000 │');
    console.log('│  🐍  Python Flask   →  http://localhost:5000  │');
    console.log('│  🗄️   Database       →  ytdl.db (SQLite)       │');
    console.log('└─────────────────────────────────────────────┘');
    console.log('');
  });

  // Kill Python process when Node exits
  process.on('exit', () => pyProc.kill());
  process.on('SIGINT', () => { pyProc.kill(); process.exit(); });
  process.on('SIGTERM', () => { pyProc.kill(); process.exit(); });
}

start();
