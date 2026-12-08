// routes/downloads.js — proxy /api/info, /api/download, /api/status to Python, write to DB
const router = require('express').Router();
const fetch = require('node-fetch');
const db = require('../db');

const FLASK = process.env.FLASK_URL || 'http://127.0.0.1:5000';

/** Safely fetch from Flask server and handle non-JSON (HTML 500/404) responses gracefully */
async function fetchFlaskJson(url, options = {}) {
  const r = await fetch(url, options);
  const text = await r.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    const cleanText = text.replace(/<[^>]*>/g, '').trim().slice(0, 150);
    return { ok: false, status: r.status, data: { error: `Python server status ${r.status}: ${cleanText || 'Non-JSON response'}` } };
  }
  return { ok: r.ok, status: r.status, data, headers: r.headers };
}

// POST /api/info — fetch video metadata
router.post('/info', async (req, res) => {
  try {
    const { status, data } = await fetchFlaskJson(`${FLASK}/api/info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
    });
    res.status(status).json(data);
  } catch (err) {
    res.status(502).json({ error: 'Python backend unavailable: ' + err.message });
  }
});

// POST /api/transcript — extract video transcript / subtitles
router.post('/transcript', async (req, res) => {
  try {
    const { status, data } = await fetchFlaskJson(`${FLASK}/api/transcript`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
    });
    res.status(status).json(data);
  } catch (err) {
    res.status(502).json({ error: 'Python backend unavailable: ' + err.message });
  }
});

// POST /api/download — start download, record in DB
router.post('/download', async (req, res) => {
  const { url, mode, quality } = req.body;
  if (!url) return res.status(400).json({ error: 'url is required' });
  try {
    const { status, data } = await fetchFlaskJson(`${FLASK}/api/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, mode, quality }),
    });
    if (data && data.task_id) {
      db.insertDownload({ task_id: data.task_id, url, mode: mode || 'video', quality: quality || 'best' });
    }
    res.status(status).json(data);
  } catch (err) {
    res.status(502).json({ error: 'Python backend unavailable: ' + err.message });
  }
});

// GET /api/status/:id — poll status, update DB row
router.get('/status/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const { ok, status, data } = await fetchFlaskJson(`${FLASK}/api/status/${id}?t=${Date.now()}`);
    if (!ok) return res.status(status).json(data);

    // Persist state changes to DB
    if (data && data.status) {
      const fields = { status: data.status };
      if (data.progress) fields.progress = data.progress;
      if (data.filename) fields.filename = data.filename;
      if (data.filepath) fields.filepath = data.filepath;
      if (data.error)    fields.error    = data.error;

      const dl = db.getDownload(id);
      if (dl) db.updateDownload(id, fields);
    }

    res.json(data);
  } catch (err) {
    res.status(502).json({ error: 'Python backend unavailable: ' + err.message });
  }
});

// GET /api/file/:id — stream downloaded file directly to client browser
router.get('/file/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const r = await fetch(`${FLASK}/api/file/${id}`);
    if (!r.ok) {
      const text = await r.text();
      let errData = { error: 'File download error' };
      try { errData = JSON.parse(text); } catch { errData = { error: `Server error ${r.status}` }; }
      return res.status(r.status).json(errData);
    }

    const cd = r.headers.get('content-disposition');
    const ct = r.headers.get('content-type');
    const cl = r.headers.get('content-length');

    if (cd) res.setHeader('Content-Disposition', cd);
    if (ct) res.setHeader('Content-Type', ct);
    if (cl) res.setHeader('Content-Length', cl);

    res.on('close', () => {
      if (!res.writableEnded && r.body && r.body.destroy) {
        r.body.destroy();
      }
    });

    r.body.pipe(res);
  } catch (err) {
    res.status(502).json({ error: 'Python backend unavailable: ' + err.message });
  }
});

// GET /api/thumb — proxy thumbnail image with required upstream Referer headers
router.get('/thumb', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).end();
  try {
    const r = await fetch(`${FLASK}/api/thumb?url=${encodeURIComponent(url)}`);
    res.status(r.status);
    ['content-type', 'content-length', 'cache-control'].forEach((h) => {
      const val = r.headers.get(h);
      if (val) res.setHeader(h, val);
    });
    res.on('close', () => {
      if (!res.writableEnded && r.body && r.body.destroy) {
        r.body.destroy();
      }
    });

    r.body.pipe(res);
  } catch (err) {
    res.status(502).end();
  }
});

// GET /api/preview — stream resolved video preview to client browser
router.get('/preview', async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ error: 'url is required' });
  try {
    const fwdHeaders = {};
    if (req.headers.range) fwdHeaders['Range'] = req.headers.range;
    const r = await fetch(`${FLASK}/api/preview?url=${encodeURIComponent(url)}`, { headers: fwdHeaders });
    res.status(r.status);
    ['content-type', 'content-length', 'content-range', 'accept-ranges'].forEach((h) => {
      const val = r.headers.get(h);
      if (val) res.setHeader(h, val);
    });
    res.on('close', () => {
      if (!res.writableEnded && r.body && r.body.destroy) {
        r.body.destroy();
      }
    });

    r.body.pipe(res);
  } catch (err) {
    res.status(502).json({ error: 'Preview unavailable: ' + err.message });
  }
});

module.exports = router;
