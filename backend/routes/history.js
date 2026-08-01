// routes/history.js — GET/DELETE download history
const router = require('express').Router();
const db = require('../db');

// GET /api/history  — returns last 100 downloads sorted by newest first
router.get('/', (req, res) => {
  try {
    const downloads = db.listDownloads(100).map(r => ({ ...r, kind: 'download' }));
    res.json({ history: downloads });
  } catch (err) {
    console.error('[history] GET error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/history — clear all downloads
router.delete('/', (req, res) => {
  try {
    db.deleteAllDownloads();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
