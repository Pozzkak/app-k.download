// routes/folder.js — proxy /api/folder, /api/browse_folder
// Also persists the folder setting in the DB
const router = require('express').Router();
const fetch = require('node-fetch');
const db = require('../db');

const FLASK = process.env.FLASK_URL || 'http://127.0.0.1:5000';

async function proxyToFlask(method, path, body, res) {
  try {
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (body) opts.body = JSON.stringify(body);
    const r = await fetch(`${FLASK}${path}`, opts);
    return await r.json();
  } catch (err) {
    res.status(502).json({ error: 'Python backend unavailable: ' + err.message });
    return null;
  }
}

// GET /api/folder
router.get('/folder', async (req, res) => {
  // Return DB-cached folder first, refresh from Flask
  const cached = db.getSetting('download_folder');
  if (cached) return res.json({ folder: cached });

  const data = await proxyToFlask('GET', '/api/folder', null, res);
  if (!data) return;
  if (data.folder) db.setSetting('download_folder', data.folder);
  res.json(data);
});

// POST /api/folder — save new folder path
router.post('/folder', async (req, res) => {
  const data = await proxyToFlask('POST', '/api/folder', req.body, res);
  if (!data) return;
  if (data.folder) db.setSetting('download_folder', data.folder);
  res.json(data);
});

// POST /api/browse_folder
router.post('/browse_folder', async (req, res) => {
  // When running inside Electron desktop app, use native OS folder picker
  if (typeof global.__kdownloadBrowseFolder === 'function') {
    try {
      const current = db.getSetting('download_folder') || '';
      const picked = await global.__kdownloadBrowseFolder(current);
      if (!picked) {
        return res.json({ folder: current, cancelled: true });
      }
      const data = await proxyToFlask('POST', '/api/folder', { folder: picked }, res);
      if (!data) return;
      if (data.folder) db.setSetting('download_folder', data.folder);
      return res.json(data);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  const data = await proxyToFlask('POST', '/api/browse_folder', null, res);
  if (!data) return;
  if (data.folder) db.setSetting('download_folder', data.folder);
  res.json(data);
});

module.exports = router;
